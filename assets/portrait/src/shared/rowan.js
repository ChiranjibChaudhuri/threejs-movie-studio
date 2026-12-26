import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import { bindFace } from './performance.js';
import { aimEyes } from './gaze.js';
import { surface, prepareMap } from './look.js';
import { seeded } from './motion.js';
import { skinResponse } from './skin.js';

const V = T.Vector3;

// The hair cards, brows and lashes in this export have skin weights but no shape keys.
// Transfer the face deltas to the small overlays once in their shared bind space.
function followFace(mesh, face) {
  const g = mesh.geometry,
    skin = face.geometry,
    base = skin.attributes.position;
  const anchors = [],
    p = new V(),
    q = new V();
  for (let i = 0; i < g.attributes.position.count; i++) {
    p.fromBufferAttribute(g.attributes.position, i);
    const near = [];
    for (let j = 0; j < base.count; j++) {
      const d = q.fromBufferAttribute(base, j).distanceToSquared(p);
      if (d < 0.000225) near.push({ j, d });
    }
    const best = near.sort((a, b) => a.d - b.d).slice(0, 3);
    const total = best.reduce((s, n) => s + 1 / (1e-7 + n.d), 0);
    anchors.push(best.map((n) => [n.j, 1 / (1e-7 + n.d) / total]));
  }
  g.morphTargetsRelative = true;
  g.morphAttributes.position = skin.morphAttributes.position.map((delta) => {
    const a = new T.Float32BufferAttribute(new Float32Array(anchors.length * 3), 3);
    anchors.forEach((list, i) => {
      p.set(0, 0, 0);
      for (const [j, w] of list) p.addScaledVector(q.fromBufferAttribute(delta, j), w);
      a.setXYZ(i, p.x, p.y, p.z);
    });
    return a;
  });
  mesh.updateMorphTargets();
  mesh.morphTargetDictionary = { ...face.morphTargetDictionary };
}

// Rebuild shading deltas for this position-only GLB before its first GPU upload.
function shadeShapes(g) {
  const scratch = new T.BufferGeometry();
  scratch.setIndex(g.index);
  const rest = g.attributes.position;
  scratch.setAttribute('position', rest.clone());
  scratch.computeVertexNormals();
  const plain = scratch.attributes.normal.array.slice();
  g.morphAttributes.normal = g.morphAttributes.position.map((d) => {
    const pos = scratch.attributes.position.array;
    for (let i = 0; i < pos.length; i++) pos[i] = rest.array[i] + d.array[i];
    scratch.computeVertexNormals();
    const diff = scratch.attributes.normal.array.slice();
    for (let i = 0; i < diff.length; i++) diff[i] -= plain[i];
    return new T.BufferAttribute(diff, 3);
  });
  scratch.dispose();
}

function detail(renderer, size, repeat, fn, slot = 'bumpMap') {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const rgb = fn(x / size, y / size);
      data.set([...(typeof rgb === 'number' ? [rgb, rgb, rgb] : rgb), 255], 4 * (size * y + x));
    }
  const t = prepareMap(new T.DataTexture(data, size, size), slot, { renderer });
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.setScalar(repeat);
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  return t;
}

function makeEyes(renderer, head, random) {
  const iris = detail(
    renderer,
    512,
    1,
    (u, v) => {
      const x = 2 * u - 1,
        y = 2 * v - 1,
        r = Math.hypot(x, y),
        a = Math.atan2(y, x);
      if (r < 0.172) return [9, 6, 5];
      if (r < 0.424) {
        const grain = 11 * Math.sin(87 * a + 8 * r) + 8 * Math.cos(141 * a - 11 * r) + random() * 17;
        const t = (1 - T.MathUtils.smoothstep(r, 0.32, 0.42)) * (37 + grain + 18 * Math.sin(a * 39));
        const ring = 1 - 0.43 * T.MathUtils.smoothstep(r, 0.35, 0.424);
        return [(41 + t) * ring, (22 + 0.6 * t) * ring, (18 + 0.32 * t) * ring];
      }
      // Limbal shadow and warmer sclera near the corners.
      const edge = T.MathUtils.smoothstep(r, 0.49, 0.92);
      const c =
        115 - 56 * Math.min(1, r * r) - 27 * y - (1 - T.MathUtils.smoothstep(r, 0.424, 0.5)) * 23;
      return [c + 10 + edge * 8, c, c - 8];
    },
    'map',
  );
  const globe = new T.SphereGeometry(0.0171, 64, 40);
  const { normal, uv } = globe.attributes;
  for (let i = 0; i < normal.count; i++)
    uv.setXY(i, 0.5 + 0.493 * normal.getX(i), 0.5 + 0.493 * normal.getY(i));
  const mat = surface(new T.MeshStandardMaterial({ map: iris }), 'cornea', {
    clearcoat: 0.38,
    clearcoatRoughness: 0.13,
    roughness: 0.135,
    specularIntensity: 0.62,
  });
  const eyes = [-1, 1].map((s) => {
    const eye = new T.Mesh(globe, mat);
    eye.position.set(s * 0.0316, 1.8327, 0.1311);
    head.attach(eye);
    return eye;
  });
  return aimEyes(eyes, { yaw: 0.31, pitch: 0.17 });
}

// Small tapered locks break the polygonal silhouette. Keep their roots rigid in head space.
function hairFibers(hair, head, random) {
  const sampler = new MeshSurfaceSampler(hair).setRandomGenerator(random).build();
  // Seed fibers only where the hair card actually has hair. Transparent UVs cover the temples.
  const uv = new T.Vector2(),
    map = hair.material.map,
    image = map?.image;
  let alpha;
  if (image?.width && image?.height && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = image.width;
    c.height = image.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0);
    alpha = ctx.getImageData(0, 0, c.width, c.height).data;
    map.updateMatrix();
  }
  const p = new V(),
    n = new V(),
    tip = new V(),
    edge = new V(),
    verts = [],
    colors = [],
    normals = [];
  for (let i = 0; i < 39000; i++) {
    sampler.sample(p, n, undefined, uv);
    if (alpha) {
      map.transformUv(uv);
      const x = T.MathUtils.clamp(Math.floor(uv.x * image.width), 0, image.width - 1);
      const y = T.MathUtils.clamp(Math.floor(uv.y * image.height), 0, image.height - 1);
      if (alpha[4 * (y * image.width + x) + 3] < 145) continue;
    }
    if (p.y < 1.81 || (p.y < 1.872 && Math.abs(p.x) < 0.05)) continue;
    if (n.dot(edge.copy(p).sub(new V(0, 1.854, 0.047))) < 0) n.negate();
    const taper = 0.38 + 0.62 * T.MathUtils.smoothstep(p.y, 1.85, 1.916);
    const length = (0.0006 + random() * 0.0022) * taper;
    tip.copy(p).addScaledVector(n, length);
    tip.y += (0.001 + random() * 0.003) * taper;
    tip.z -= random() * 0.004;
    tip.x += random() * 0.002 - 0.001;
    edge
      .set(random() - 0.5, random() - 0.5, random() - 0.5)
      .normalize()
      .multiplyScalar(0.00015 + random() * 0.00013);
    const value = random() < 0.11 ? 0.093 + random() * 0.083 : 0.016 + random() * 0.031;
    verts.push(
      p.x - edge.x,
      p.y - edge.y,
      p.z - edge.z,
      p.x + edge.x,
      p.y + edge.y,
      p.z + edge.z,
      tip.x,
      tip.y,
      tip.z,
    );
    for (let j = 0; j < 3; j++) {
      colors.push(value, value * 0.91, value * 0.84);
      normals.push(n.x, n.y, n.z);
    }
  }
  const geo = new T.BufferGeometry();
  for (const [key, a] of Object.entries({ position: verts, color: colors, normal: normals }))
    geo.setAttribute(key, new T.Float32BufferAttribute(a, 3));
  head.attach(
    new T.Mesh(
      geo,
      new T.MeshPhysicalMaterial({
        side: T.DoubleSide,
        vertexColors: true,
        roughness: 0.99,
        specularIntensity: 0.04,
      }),
    ),
  );
}

// The GLB exports both sets of teeth in a single mesh. Classify whole connected
// islands in this particular bind pose so no tooth can stretch across the hinge.
function jawHinge(mesh, tongue = false) {
  const g = mesh.geometry,
    pos = g.attributes.position;
  const ids = Array.from({ length: pos.count }, (_, i) => i);
  function root(i) {
    while (ids[i] !== i) i = ids[i] = ids[ids[i]];
    return i;
  }
  const f = g.index.array;
  for (let i = 0; i < f.length; i += 3) {
    ids[root(f[i + 1])] = root(f[i]);
    ids[root(f[i + 2])] = root(f[i]);
  }
  const low = new Set();
  for (let i = 0; i < pos.count; i++) if (tongue || pos.getY(i) < 1.756) low.add(root(i));
  const hinge = new V(0, 1.79, 0.061),
    axis = new V(1, 0, 0),
    p = new V();
  const delta = new T.Float32BufferAttribute(new Float32Array(pos.count * 3), 3);
  for (let i = 0; i < pos.count; i++)
    if (low.has(root(i))) {
      p.fromBufferAttribute(pos, i);
      const d = p.clone().sub(hinge).applyAxisAngle(axis, 0.47).add(hinge).sub(p);
      delta.setXYZ(i, d.x, d.y, d.z);
    }
  g.morphTargetsRelative = true;
  g.morphAttributes.position = [delta];
  mesh.updateMorphTargets();
  mesh.morphTargetDictionary = { jawOpen: 0 };
  return (v) => {
    mesh.morphTargetInfluences[0] = v;
  };
}

export async function rowan(renderer, seed, loaded) {
  const { scene: root } = loaded ?? (await new GLTFLoader().loadAsync('/media/rowan.glb'));
  const random = seeded(seed),
    head = root.getObjectByName('head'),
    chest = root.getObjectByName('spine_03');
  const parts = {};
  root.traverse((m) => {
    if (!m.isMesh) return;
    parts[m.material.name.split('.')[1]] = m;
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = true;
    if (m.material.map)
      m.material.map.anisotropy = Math.min(
        8,
        renderer.capabilities?.getMaxAnisotropy() ?? renderer.getMaxAnisotropy?.() ?? 1,
      );
  });
  const { Body: body, Suit: suit, short04: hair, eyebrow004: brow, eyelashes01: lash } = parts;
  parts['low-poly'].visible = false;
  // Approximate occlusion inside the unlit mouth. Prevent direct softbox glints on teeth.
  for (const [mesh, tint] of [
    [parts.teeth_shape01, 0x988479],
    [parts.tongue01, 0x54232b],
  ]) {
    const source = mesh.material;
    mesh.material = new T.MeshLambertMaterial({ map: source.map, color: tint, side: T.DoubleSide });
    source.dispose();
  }
  const set = (m, role, values) => {
    const original = m.material;
    m.material = surface(original, role, values);
    original.dispose();
  };
  set(body, 'skin', {
    bumpMap: detail(renderer, 512, 6, () => random() * 255),
    bumpScale: 0.16,
    roughness: 0.46,
    specularIntensity: 0.52,
  });
  const wrinkle = renderer.isWebGLRenderer ? skinResponse(body.material) : () => {};
  set(suit, 'cloth', {
    color: 0x152436,
    sheenColor: 0x485364,
    sheen: 0.22,
    bumpMap: detail(
      renderer,
      256,
      10,
      (x, y) =>
        110 + 46 * Math.cos(x * 201) + 55 * Math.sin(y * 201 + 1.6 * Math.cos(x * 201)) + random() * 40,
    ),
    bumpScale: 0.34,
  });
  set(hair, 'hair', {
    color: 0x837970,
    alphaTest: renderer.isWebGLRenderer ? 0.035 : 0.22,
    transparent: !!renderer.isWebGLRenderer,
    depthWrite: !renderer.isWebGLRenderer,
    roughness: 0.76,
    specularIntensity: 0.31,
  });
  for (const m of [brow, lash]) {
    m.material.alphaTest = 0.04;
    if (m === lash) {
      m.material.transparent = true;
      m.material.depthWrite = false;
      m.material.opacity = 0.44;
      m.material.color.set(0x765f56);
    }
    m.material.alphaToCoverage = m === brow;
    m.material.roughness = 0.93;
    m.castShadow = false;
    followFace(m, body);
  }
  // Relax the steep stock brows and let the inner ends move with the skin.
  const arc = brow.geometry.attributes.position;
  for (let i = 0; i < arc.count; i++) {
    const x = Math.abs(arc.getX(i)),
      lift = 0.0032 * (1 - T.MathUtils.smoothstep(x, 0.012, 0.054));
    arc.setY(i, arc.getY(i) + lift);
    arc.setZ(i, arc.getZ(i) + 0.00035);
  }
  brow.material.transparent = true;
  brow.material.opacity = 0.94;
  brow.material.alphaToCoverage = false;
  brow.material.depthWrite = false;
  shadeShapes(body.geometry);
  root.updateMatrixWorld(true);
  // A high rib-knit collar follows the chest and covers the open neckline on the stock jacket.
  const pts = [];
  for (let i = 0; i < 32; i++) {
    const a = (i * Math.PI) / 16;
    pts.push(new V(0.087 * Math.sin(a), 1.679 - 0.029 * Math.cos(a), 0.032 + 0.074 * Math.cos(a)));
  }
  const piping = new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), 160, 0.014, 24, true);
  const knit = surface(suit.material, 'cloth', {
    color: 0x152131,
    sheen: 0.25,
    bumpMap: detail(renderer, 256, 5, (x, y) => 125 + 85 * Math.cos(x * 314.16) + random() * 30),
    bumpScale: 0.245,
  });
  const collar = new T.Mesh(piping, knit);
  collar.castShadow = collar.receiveShadow = true;
  chest.attach(collar);
  const look = makeEyes(renderer, head, random);
  hairFibers(hair, head, random);
  const jaws = [jawHinge(parts.teeth_shape01), jawHinge(parts.tongue01, true)];
  const face = bindFace(root, {
    include: (m) => m === body || m === brow || m === lash,
    required: [
      'eyeBlinkLeft',
      'eyeBlinkRight',
      'mouthSmileLeft',
      'mouthSmileRight',
      'browInnerUp',
      'jawOpen',
    ],
  });
  const headBase = head.quaternion.clone(),
    chestBase = chest.quaternion.clone();
  const rotation = new T.Quaternion(),
    angles = new T.Euler(),
    target = new V();
  function act(sample, [pitch, yaw, tilt, breath]) {
    chest.quaternion
      .copy(chestBase)
      .multiply(rotation.setFromEuler(angles.set(breath, yaw * 0.21, tilt * 0.12, 'YXZ')));
    head.quaternion.copy(headBase).multiply(rotation.setFromEuler(angles.set(pitch, yaw, tilt, 'YXZ')));
    const [x, y] = sample.gaze;
    const eyes = look(target.set(x * 0.97, 1.824 + y * 0.74, 2.1));
    // Eye aim is in world space. Drive the lids from the resulting head-relative angle.
    for (const [i, side] of ['Right', 'Left'].entries()) {
      const open = 1 - sample.weights['eyeBlink' + side];
      sample.weights['eyeLookUp' + side] = Math.max(0, eyes[i].pitch / 0.34) * open;
      sample.weights['eyeLookDown' + side] = Math.max(0, -eyes[i].pitch / 0.34) * open;
    }
    face.apply(sample);
    const w = sample.weights;
    wrinkle(w);
    const opening =
      (w.jawOpen ?? 0) + 0.51 * (w.viseme_aa ?? 0) + 0.16 * (w.viseme_O ?? 0) + 0.09 * (w.viseme_E ?? 0);
    for (const move of jaws) move(Math.min(1, opening));
    return { eyes, opening };
  }
  return { root, act, head, chest, validateSpeech: face.validateSpeech };
}
