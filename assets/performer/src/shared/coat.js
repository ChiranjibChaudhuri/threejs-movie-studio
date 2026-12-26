import * as T from 'three';
import { ease, seeded } from './motion.js';

// Facial zones are calibrated in the UV space of the fitted front atlas.
// Store relative displacements on the actual skinned geometry, before skinning.
export function expressions(actor) {
  const skin = actor.getObjectByName('Performer'),
    g = skin.geometry;
  const { position: p, uv } = g.attributes;
  if (!uv || !skin.isSkinnedMesh) throw Error('Expected fitted, textured Fern skin');
  const morphs = ['blink', 'smile', 'ear', 'lookX', 'lookY'].map((name) => {
    const a = new T.BufferAttribute(new Float32Array(p.count * 3), 3);
    a.name = name;
    return a;
  });
  const [blink, smile, ear, horizontal, vertical] = morphs;
  for (let i = 0; i < p.count; i++) {
    const x = uv.getX(i) * 1254,
      y = uv.getY(i) * 1254;
    const s = x > 627 ? 1 : -1;
    if (p.getY(i) < 1.24) continue;
    const dx = x - (s > 0 ? 678 : 584),
      dy = y - 145;
    const lid = (1 - ease(Math.abs(dx), 14, 36)) * (1 - ease(Math.abs(dy), 15, 38));
    const iris = 1 - ease(Math.hypot(dx, dy), 8, 26);
    blink.setXYZ(i, 0, 0.00122 * dy * lid, -0.002 * lid);
    horizontal.setX(i, 0.008 * iris);
    vertical.setY(i, 0.006 * iris);
    const cheek = 1 - ease(Math.hypot((x - 632 - 43 * s) * 0.81, y - 211), 6, 42);
    const brow = 1 - ease(Math.hypot(dx, y - 108), 6, 35);
    smile.setXYZ(i, 0.006 * s * cheek, 0.013 * cheek + 0.006 * brow, 0.004 * cheek);
    const feather = ease(Math.abs(p.getX(i)), 0.054, 0.169) * ease(p.getY(i), 1.47, 1.595);
    ear.setXYZ(i, s * 0.012 * feather, -0.024 * feather, -0.044 * feather);
  }
  g.morphTargetsRelative = true;
  g.morphAttributes.position = morphs;
  skin.updateMorphTargets();
  skin.frustumCulled = false;
  skin.castShadow = skin.receiveShadow = true;
  skin.material.map.anisotropy = 8;
  guardHair(skin);
  return (state) => {
    morphs.forEach(({ name }, i) => {
      skin.morphTargetInfluences[i] = state[name];
    });
  };
}

// Fine tapered guard hairs break up the silhouette. Inherit the bind skin,
// UVs and facial motion of the attachment point. No camera-facing sprites.
function guardHair(skin) {
  const g = skin.geometry,
    { position, normal, uv, color, skinIndex, skinWeight } = g.attributes;
  const random = seeded(431),
    p = [],
    n = [],
    tex = [],
    tint = [],
    joints = [],
    weights = [],
    morph = g.morphAttributes.position.map(() => []);
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    v = new T.Vector3(),
    side = new T.Vector3();
  const idx = g.index;
  for (let k = 0; k < idx.count; k += 3) {
    const i = idx.getX(k),
      j = idx.getX(k + 1),
      l = idx.getX(k + 2);
    if (position.getY(i) < 1.292) continue;
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, j);
    c.fromBufferAttribute(position, l);
    if (Math.abs(a.x) < 0.112 && a.z > 0.025 && a.y < 1.48) continue;
    const u = uv.getX(i),
      w = uv.getY(i),
      s = Math.sign(a.x);
    if (Math.abs(u - uv.getX(j)) > 0.12) continue;
    const normalAtRoot = new T.Vector3().fromBufferAttribute(normal, i);
    for (let h = 0; h < 3; h++) {
      const r = random(),
        q = random() * (1 - r);
      const base = a
        .clone()
        .multiplyScalar(1 - r - q)
        .addScaledVector(b, r)
        .addScaledVector(c, q);
      const root = base.clone().addScaledVector(normalAtRoot, -0.00065);
      v.set(
        0.6 * s + random() * 0.36,
        (a.y > 1.49 ? 0.31 : -0.79) + random() * 0.4,
        -0.27 + random() * 0.6,
      );
      v.addScaledVector(normalAtRoot, 0.65)
        .normalize()
        .multiplyScalar(0.003 + random() * 0.006);
      side
        .crossVectors(v, normalAtRoot)
        .normalize()
        .multiplyScalar(0.00025 + 0.00029 * random());
      const gain = 0.71 + random() * 0.43;
      for (const point of [root.clone().add(side), root.clone().sub(side), root.clone().add(v)]) {
        p.push(...point.toArray());
        n.push(...normalAtRoot.toArray());
        tex.push(
          u + r * (uv.getX(j) - u) + q * (uv.getX(l) - u),
          w + r * (uv.getY(j) - w) + q * (uv.getY(l) - w),
        );
        for (let m = 0; m < 3; m++) tint.push(gain * color.getComponent(i, m));
        for (let m = 0; m < 4; m++) {
          joints.push(skinIndex.getComponent(i, m));
          weights.push(skinWeight.getComponent(i, m));
        }
        morph.forEach((list, m) =>
          list.push(...g.morphAttributes.position[m].array.subarray(i * 3, i * 3 + 3)),
        );
      }
    }
  }
  const geo = new T.BufferGeometry();
  for (const [name, list, d] of [
    ['position', p, 3],
    ['normal', n, 3],
    ['color', tint, 3],
    ['uv', tex, 2],
    ['skinWeight', weights, 4],
  ])
    geo.setAttribute(name, new T.Float32BufferAttribute(list, d));
  geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(joints, 4));
  geo.morphTargetsRelative = true;
  geo.morphAttributes.position = morph.map((data) => new T.Float32BufferAttribute(data, 3));
  const mat = skin.material.clone();
  mat.side = T.DoubleSide;
  const coat = new T.SkinnedMesh(geo, mat);
  coat.name = 'Guard hair';
  coat.bind(skin.skeleton, skin.bindMatrix);
  coat.frustumCulled = false;
  coat.receiveShadow = true;
  coat.morphTargetInfluences = skin.morphTargetInfluences;
  skin.add(coat);
}

// Bend a tapered, ringed brush along its moving centreline. Regenerate
// absolute coordinates so the ray tracer sees the same geometry as WebGL.
export function brush(actor) {
  const segments = 68,
    n = 36,
    g = new T.BufferGeometry(),
    indices = [],
    colors = [],
    random = seeded(162);
  const pos = new T.BufferAttribute(new Float32Array((segments + 1) * n * 3), 3);
  for (let r = 0; r <= segments; r++) {
    for (let j = 0; j < n; j++) {
      const k = r * n + j,
        m = r * n + ((j + 1) % n);
      if (r < segments) indices.push(k, m, k + n, k + n, m, m + n);
      const tint = new T.Color(0x5c2a21).lerp(
        new T.Color(0xbe5927),
        ease(Math.sin(r * 0.47 + 0.28 * random()), -0.34, 0.32),
      );
      tint.lerp(new T.Color(0xffcd94), ease(r, 60, 65)).multiplyScalar(0.8 + 0.35 * random());
      colors.push(...tint.toArray());
    }
  }
  g.setIndex(indices);
  g.setAttribute('position', pos);
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const mesh = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  actor.getObjectByName('Hips').add(mesh);
  return ({ sway, lag }) => {
    const curve = new T.CatmullRomCurve3([
      new T.Vector3(0, 0.035, -0.07),
      new T.Vector3(-0.12, -0.066, -0.25),
      new T.Vector3(-0.35, -0.226 + sway * 0.09, -0.31),
      new T.Vector3(-0.59, -0.244 + sway * 0.16, -0.28),
      new T.Vector3(-0.775 + 0.065 * lag, -0.106 + lag * 0.185, -0.16 + lag * 0.16),
      new T.Vector3(-0.826 + 0.098 * lag, 0.148 + lag * 0.2, -0.096 + lag * 0.21),
    ]);
    const basis = curve.computeFrenetFrames(segments, false);
    const v = new T.Vector3();
    for (let r = 0; r <= segments; r++) {
      const u = r / segments,
        c = curve.getPointAt(u);
      for (let j = 0; j < n; j++) {
        const angle = (j * 2 * Math.PI) / n,
          rad =
            (0.054 + 0.053 * Math.sin(2.53 * u)) *
            Math.sqrt(1 - ease(u, 0.81, 1) ** 0.6) *
            (1 + 0.023 * Math.cos(angle * 9 + r * 0.44));
        v.copy(c)
          .addScaledVector(basis.normals[r], rad * Math.cos(angle))
          .addScaledVector(basis.binormals[r], rad * Math.sin(angle));
        pos.setXYZ(r * n + j, v.x, v.y, v.z);
      }
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    g.computeBoundingSphere();
  };
}
