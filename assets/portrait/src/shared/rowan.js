import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import { bindFace } from './performance.js';
import { aimEyes } from './gaze.js';
import { surface, prepareMap } from './look.js';
import { seeded } from './motion.js';
import { sweater } from './knit.js';
import { sculpt, refineHead, facialFolds } from './sculpt.js';
import { fitFace } from './scan.js';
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
      if (r < 0.187) return [14, 10, 9];
      if (r < 0.424) {
        const grain =
          11 * Math.sin(87 * a + 8 * r) + 8 * Math.cos(141 * a - 11 * r) + random() * 17;
        const t =
          (1 - T.MathUtils.smoothstep(r, 0.32, 0.42)) * (37 + grain + 18 * Math.sin(a * 39));
        const ring = 0.73 - 0.43 * T.MathUtils.smoothstep(r, 0.318, 0.424);
        return [(41 + t) * ring, (26 + 0.64 * t) * ring, (18 + 0.32 * t) * ring];
      }
      // Limbal shadow and warmer sclera near the corners.
      const edge = T.MathUtils.smoothstep(r, 0.49, 0.92);
      const c =
        112 - 41 * Math.min(1, r * r) - 27 * y - (1 - T.MathUtils.smoothstep(r, 0.424, 0.5)) * 23;
      return [c + 10 + edge * 8, c, c - 8];
    },
    'map',
  );
  const globe = new T.SphereGeometry(0.0171, 96, 64);
  const { normal, uv } = globe.attributes;
  for (let i = 0; i < normal.count; i++)
    uv.setXY(i, 0.5 + 0.493 * normal.getX(i), 0.5 + 0.493 * normal.getY(i));
  // A rounded corneal cap over the iris. Its changing slope catches the key
  // even when the globe is turned away from the lens.
  const pos = globe.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const cap = T.MathUtils.smoothstep(normal.getZ(i), 0.868, 1);
    pos.setZ(i, pos.getZ(i) + 0.00046 * cap * cap);
  }
  globe.computeVertexNormals();
  const mat = surface(new T.MeshStandardMaterial({ map: iris }), 'cornea', {
    clearcoat: 0.28,
    clearcoatRoughness: 0.13,
    roughness: 0.118,
    specularIntensity: 0.39,
  });
  const lids = [0, 1].map(() => ({ value: new T.Vector4() }));
  const eyes = [-1, 1].map((s, i) => {
    const material = i ? mat.clone() : mat;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.lids = lids[i];
      shader.fragmentShader =
        'uniform vec4 lids;\n' +
        shader.fragmentShader
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
          vec2 st=(vMapUv-.5)*2.;
          vec2 socket=st+lids.xy;
          float corner=smoothstep(.38,.84,abs(socket.x));
          float shade=smoothstep(.025,.32,socket.y+lids.z+.14*corner);
          float edge=smoothstep(.10,.35,-socket.y+lids.w+.08*corner);
          diffuseColor.rgb*=vec3(1.,.985,.96)*(1.-.64*shade)*(1.-.52*edge)*(1.-.52*corner);
          diffuseColor.rgb+=vec3(.048,.011,.009)*corner;
        `,
          )
          .replace(
            '#include <opaque_fragment>',
            `
          // Soft rectangular window on the view-facing corneal surface.
          vec2 reflection=reflect(-normalize(vViewPosition),normal).xy;
          vec2 pane=abs(reflection-vec2(-.236,.053));
          float windowLight=1.-smoothstep(.022,.067,max(pane.x,pane.y*1.25));
          float spec=1.-smoothstep(.013,.04,length(reflection-vec2(.18,-.083)));
          outgoingLight*=1.-.34*shade-.24*corner;
          outgoingLight+=vec3(1.,.91,.79)*(windowLight*.85+spec*.52)*(1.-.64*shade);
          outgoingLight+=vec3(.09,.056,.028)*(1.-smoothstep(.018,.052,length(st-vec2(.08,.096))));
          #include <opaque_fragment>`,
          );
    };
    const eye = new T.Mesh(globe, material);
    eye.name = i ? 'Eye_L' : 'Eye_R';
    eye.position.set(s * 0.0316, 1.8324, 0.1311);
    head.attach(eye);
    return eye;
  });
  const aim = aimEyes(eyes, { yaw: 0.31, pitch: 0.17 });
  return (target, w) => {
    const state = aim(target);
    state.forEach(({ yaw, pitch }, i) => {
      const side = i ? 'Left' : 'Right';
      const close = w['eyeBlink' + side] ?? 0;
      lids[i].value.set(
        yaw,
        pitch,
        0.19 * close - 0.055 * (w['eyeWide' + side] ?? 0),
        0.095 * (w['eyeSquint' + side] ?? 0),
      );
    });
    return state;
  };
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
  const bend = new V(),
    axis = new V(),
    strand = new V();
  for (let i = 0; i < 32000; i++) {
    sampler.sample(p, n, undefined, uv);
    if (alpha) {
      map.transformUv(uv);
      const x = T.MathUtils.clamp(Math.floor(uv.x * image.width), 0, image.width - 1);
      const y = T.MathUtils.clamp(Math.floor(uv.y * image.height), 0, image.height - 1);
      if (alpha[4 * (y * image.width + x) + 3] < 145) continue;
    }
    if (p.y < 1.785 || (p.z > 0 && p.y < 1.872 && Math.abs(p.x) < 0.05)) continue;
    if (n.dot(edge.copy(p).sub(new V(0, 1.854, 0.047))) < 0) n.negate();
    const taper =
      (0.38 + 0.62 * T.MathUtils.smoothstep(p.y, 1.85, 1.916)) *
      T.MathUtils.smoothstep(p.y, 1.785, 1.824);
    // Comb in small coherent locks. Curve and taper each ribbon back into the cut.
    const lock = Math.sin(515 * p.x + 163 * p.z) + 0.32 * Math.cos(318 * p.y - 275 * p.x);
    const length = (0.0021 + random() * 0.0051) * taper;
    axis.set(0.32 * lock - 0.16, 0.48 + 0.27 * lock, -0.91).normalize();
    tip.copy(p).addScaledVector(n, -0.00027);
    const width = 0.000119 + random() * 0.000126;
    edge.crossVectors(n, axis).normalize().multiplyScalar(width);
    bend
      .copy(tip)
      .addScaledVector(n, length * 0.45)
      .addScaledVector(axis, length * 0.42);
    strand
      .copy(tip)
      .addScaledVector(n, length * 0.19)
      .addScaledVector(axis, length);
    const temple = 1 - T.MathUtils.smoothstep(p.y, 1.844, 1.921);
    const silver = random() < 0.1 + temple * 0.37;
    const value = silver ? 0.15 + random() * 0.148 : 0.019 + random() * 0.043;
    const vertex = (center, f, c) => {
      verts.push(center.x + edge.x * f, center.y + edge.y * f, center.z + edge.z * f);
      colors.push(value * c, value * c * 0.91, value * c * 0.83);
      normals.push(n.x, n.y, n.z);
    };
    vertex(tip, -1, 0.48);
    vertex(tip, 1, 0.48);
    vertex(bend, -0.7, 1);
    vertex(tip, 1, 0.48);
    vertex(bend, 0.7, 1);
    vertex(bend, -0.7, 1);
    vertex(bend, -0.7, 1);
    vertex(bend, 0.7, 1);
    vertex(strand, 0, 0.86);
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
        roughness: 0.93,
        specularIntensity: 0.024,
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

export async function rowan(
  renderer,
  seed,
  loaded,
  shape,
  detailLevel = 'standard',
  profile,
  skin = true,
) {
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
  // Tuck the original long nape cards back against the neck below the fade.
  const roots = hair.geometry.attributes.position;
  for (let i = 0; i < roots.count; i++) {
    const y = roots.getY(i),
      z = roots.getZ(i);
    if (z >= 0.012 || y > 1.838) continue;
    const x = roots.getX(i);
    const height = y + 0.035 * (1 - T.MathUtils.smoothstep(y, 1.738, 1.83));
    // Follow the occipital curve and taper the tips against the stock neck.
    const t = T.MathUtils.clamp((height - 1.773) / 0.065, 0, 1);
    const back = -0.023 - 0.037 * t + 8.8 * x * x;
    const follow = 1 - T.MathUtils.smoothstep(y, 1.796, 1.838);
    roots.setZ(i, T.MathUtils.lerp(z, back + 0.12 * (z - back), follow));
    roots.setY(i, height);
  }
  hair.geometry.computeBoundingSphere();
  // Approximate occlusion inside the unlit mouth. Prevent direct softbox glints on teeth.
  for (const [mesh, tint] of [
    [parts.teeth_shape01, 0x6c5247],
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
    bumpScale: 0.024,
    color: 0xd2dce4,
    roughness: 0.48,
    specularIntensity: 0.54,
  });
  const wrinkle = skin && renderer.isWebGLRenderer ? skinResponse(body.material) : () => {};
  set(hair, 'hair', {
    color: 0x716b65,
    alphaTest: renderer.isWebGLRenderer ? 0.035 : 0.22,
    transparent: !!renderer.isWebGLRenderer,
    depthWrite: !renderer.isWebGLRenderer,
    roughness: 0.88,
    specularIntensity: 0.052,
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
      lift = 0.0022 * (1 - T.MathUtils.smoothstep(x, 0.012, 0.054));
    arc.setY(i, arc.getY(i) + lift + 0.18 * (arc.getY(i) - 1.844));
    arc.setZ(i, arc.getZ(i) + 0.00035);
  }
  brow.material.transparent = true;
  brow.material.opacity = 0.94;
  brow.material.alphaToCoverage = false;
  brow.material.depthWrite = false;
  root.updateMatrixWorld(true);
  sweater(chest, suit, body, (...args) => detail(renderer, ...args), seeded(seed + 7));
  if (profile) fitFace(body.geometry, profile);
  sculpt(body.geometry, shape);
  if (detailLevel !== 'draft') refineHead(body.geometry);
  if (detailLevel === 'high') refineHead(body.geometry);
  facialFolds(body);
  shadeShapes(body.geometry);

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
    head.quaternion
      .copy(headBase)
      .multiply(rotation.setFromEuler(angles.set(pitch, yaw, tilt, 'YXZ')));
    const [x, y] = sample.gaze;
    const eyes = look(target.set(x * 0.97, 1.824 + y * 0.74, 2.1), sample.weights);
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
      (w.jawOpen ?? 0) +
      0.51 * (w.viseme_aa ?? 0) +
      0.16 * (w.viseme_O ?? 0) +
      0.09 * (w.viseme_E ?? 0);
    for (const move of jaws) move(Math.min(1, opening));
    return { eyes, opening };
  }
  return { root, act, head, chest, validateSpeech: face.validateSpeech };
}
