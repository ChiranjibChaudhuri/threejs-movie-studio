import * as T from 'three';
import { openMuzzle } from './muzzle.js';
import { eyeRig } from './eyes.js';
import { ease, seeded } from './motion.js';

// Facial zones are calibrated in the UV space of the fitted front atlas.
// Store relative displacements on the actual skinned geometry, before skinning.
export function expressions(actor) {
  const skin = actor.getObjectByName('Performer'),
    g = skin.geometry;
  const { jaw, cuts } = openMuzzle(skin);
  const { position: p, uv } = g.attributes;
  if (!uv || !skin.isSkinnedMesh) throw Error('Expected fitted, textured Fern skin');
  const morphs = ['smile', 'ear', 'alert', 'squint', 'breath'].map((name) => {
    const a = new T.BufferAttribute(new Float32Array(p.count * 3), 3);
    a.name = name;
    return a;
  });
  const [smile, ear, alert, squint, breath] = morphs;
  const head = actor.getObjectByName('Head');
  const centres = [-0.0556, 0.0661].map((x) => head.worldToLocal(new T.Vector3(x, 1.42, 0.131)));
  const [sx, sy] = skin.userData.frontUVScale ?? [1, 1];
  const surface = {
    map: skin.material.map,
    // Sample the fur immediately surrounding the eye. Return to the
    // original photo coordinates toward the outside of the socket.
    uv: (sign, c, s, q) => [
      (sx * ((sign > 0 ? 678 : 584) + c * (17.8 + 9.7 * q))) / 1254,
      (sy * (146.2 - sign * c * 1.92 - s * (13.9 + 10.5 * q))) / 1254,
    ],
  };
  const eyes = eyeRig(head, centres, { surface });
  for (let i = 0; i < p.count; i++) {
    const x = (uv.getX(i) * 1254) / sx,
      y = (uv.getY(i) * 1254) / sy;
    const s = Math.sign(p.getX(i));
    if (p.getY(i) < 1.24) continue;
    const dx = x - (s > 0 ? 678 : 584),
      dy = y - 145;
    // Hold the painted eyes behind the new globe and lids.
    if (p.getZ(i) > 0.07) {
      const radius = Math.hypot(dx / 22, dy / 17);
      p.setZ(i, p.getZ(i) - 0.013 * (1 - ease(radius, 0.68, 1.17)));
    }
    const bridge = 1 - ease(Math.hypot(x - 632, y - 186), 6, 25);
    breath.setXYZ(i, 0.0015 * bridge * s, 0.001 * bridge, 0.0017 * bridge);
    const cheek = 1 - ease(Math.hypot((x - 632 - 43 * s) * 0.81, y - 211), 6, 42);
    const brow = 1 - ease(Math.hypot(dx, y - 108), 6, 35);
    smile.setXYZ(i, 0.007 * s * cheek, 0.014 * cheek + 0.003 * brow, 0.004 * cheek);
    alert.setXYZ(i, 0.002 * s * brow, brow * (0.015 - (0.004 * dx * s) / 22), 0.003 * brow);
    squint.setXYZ(i, 0.001 * s * cheek, 0.006 * cheek - 0.005 * brow, 0.004 * cheek);
    const feather = ease(Math.abs(p.getX(i)), 0.054, 0.169) * ease(p.getY(i), 1.47, 1.595);
    ear.setXYZ(i, s * 0.012 * feather, -0.024 * feather, -0.044 * feather);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  g.morphTargetsRelative = true;
  // Keep both boundaries of the mouth welded during cheek and brow poses.
  for (const [top, , ...inner] of cuts)
    for (const i of inner) {
      for (const channel of morphs) channel.copyAt(i, channel, top);
      g.attributes.normal.setXYZ(i, 0, 0, 1);
    }
  morphs.push(jaw);
  g.morphAttributes.position = morphs;
  skin.updateMorphTargets();
  skin.frustumCulled = false;
  skin.castShadow = skin.receiveShadow = true;
  skin.material.map.anisotropy = 8;
  guardHair(skin);
  return (state) => {
    eyes(state);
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
      for (const point of [root.clone().sub(side), root.clone().add(side), root.clone().add(v)]) {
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

// Anchor each tapered strand to two neighbouring cross-sections. Both
// ends follow the tail while the tangent combs from the root to the tip.
function groomTail(tail, segments, n, random) {
  const count = 11800,
    source = tail.geometry.attributes;
  const geo = new T.BufferGeometry(),
    roots = [];
  const points = new T.BufferAttribute(new Float32Array(count * 9), 3),
    normals = points.clone(),
    colors = points.clone();
  for (let i = 0; i < count; i++) {
    const u = 1 + random() * (segments - 2),
      v = random() * n,
      r = Math.floor(u),
      j = Math.floor(v);
    const a = r * n + j,
      b = r * n + ((j + 1) % n);
    roots.push({
      a,
      b,
      f: v - j,
      g: u - r,
      length: 0.015 + 0.026 * random(),
      lift: 0.0035 + 0.009 * random(),
      width: 0.00052 + 0.00053 * random(),
    });
    const gain = 0.82 + random() * 0.37;
    for (let k = 0; k < 3; k++) {
      const shade = gain * (k === 2 ? 1.12 : 0.94);
      colors.setXYZ(
        3 * i + k,
        source.color.getX(a) * shade,
        source.color.getY(a) * shade,
        source.color.getZ(a) * shade,
      );
    }
  }
  geo.setAttribute('position', points);
  geo.setAttribute('normal', normals);
  geo.setAttribute('color', colors);
  const mesh = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({ roughness: 0.94, vertexColors: true, side: T.DoubleSide }),
  );
  mesh.name = 'Tail groom';
  mesh.frustumCulled = false;
  tail.add(mesh);
  const start = new T.Vector3(),
    next = new T.Vector3(),
    tmp = new T.Vector3(),
    normal = new T.Vector3(),
    side = new T.Vector3();
  return () => {
    for (let i = 0; i < count; i++) {
      const { a, b, f, g, length, lift, width } = roots[i];
      start.fromBufferAttribute(source.position, a).lerp(tmp.fromBufferAttribute(source.position, b), f);
      next
        .fromBufferAttribute(source.position, a + n)
        .lerp(tmp.fromBufferAttribute(source.position, b + n), f);
      normal
        .fromBufferAttribute(source.normal, a)
        .lerp(tmp.fromBufferAttribute(source.normal, b), f)
        .normalize();
      const along = next.sub(start);
      start.addScaledVector(along, g).addScaledVector(normal, -0.0007);
      side.crossVectors(along, normal).normalize().multiplyScalar(width);
      for (let k = 0; k < 3; k++) {
        tmp.copy(start);
        if (k === 2) tmp.addScaledVector(along.normalize(), length).addScaledVector(normal, lift);
        else tmp.addScaledVector(side, k === 0 ? -1 : 1);
        points.setXYZ(3 * i + k, tmp.x, tmp.y, tmp.z);
        normals.setXYZ(3 * i + k, normal.x, normal.y, normal.z);
      }
    }
    points.needsUpdate = normals.needsUpdate = true;
    geo.computeBoundingSphere();
  };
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
  const groom = groomTail(mesh, segments, n, random);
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
    groom();
  };
}
