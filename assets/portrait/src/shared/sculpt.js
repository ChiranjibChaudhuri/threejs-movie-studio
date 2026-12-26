import * as T from 'three';
import { validateShape } from './fit.js';
import character from './character.json' with { type: 'json' };
import { expressions, faceTrack } from './performance.js';

export function portraitTrack(performance = {}, library = character.poses) {
  if (!performance.beats) return faceTrack(performance);
  faceTrack(performance);
  const beats = performance.beats.map((b) => {
    if (b.pose === undefined) return b;
    const mix = b.poseMix ?? 1;
    if (
      !Object.hasOwn(library, b.pose) ||
      typeof b.pose !== 'string' ||
      !Number.isFinite(mix) ||
      mix < 0 ||
      mix > 1
    )
      throw Error('Invalid reference pose or mix at ' + b.at + ' (' + b.pose + ')');
    const mood = expressions[b.mood ?? 'neutral'];
    if (!mood) throw Error('Invalid performance.beats mood ' + b.mood);
    const detected = library[b.pose],
      set = {};
    for (const k of new Set([...Object.keys(mood), ...Object.keys(detected)])) {
      const v = detected[k] ?? 0;
      if (
        !Number.isFinite(v) ||
        v < 0 ||
        v > 1 ||
        !/^(mouth|brow|eyeWide|eyeSquint|cheek|nose|jaw)/.test(k)
      )
        throw Error('Invalid reference channel ' + k);
      set[k] = (b.amount ?? 1) * T.MathUtils.lerp(mood[k] ?? 0, v, mix);
    }
    return { ...b, set: { ...set, ...b.set } };
  });
  return faceTrack({ ...performance, beats });
}

// Smooth displacements in Rowan's bind coordinates. Socket centres, skull, neck
// and teeth stay registered. Carry the same rest-space offset through each shape.
export function sculpt(g, shape = character.shape) {
  const s = validateShape(shape),
    p = g.attributes.position;
  const ramp = T.MathUtils.smoothstep;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * 1000,
      y = p.getY(i) * 1000,
      z = p.getZ(i) * 1000;
    if (y < 1688 || y > 1872 || z < 20) continue;
    const a = Math.abs(x),
      mid = ramp(z, 20, 110),
      front = ramp(z, 112, 156);
    const jaw = mid * ramp(y, 1688, 1730) * (1 - ramp(y, 1750, 1798));
    const cheek = mid * ramp(y, 1750, 1798) * (1 - ramp(y, 1808, 1864));
    const oral = front * (1 - ramp(a, 25, 47)) * (1 - ramp(Math.abs(y - 1761), 9, 23));
    const nose = front * (1 - ramp(a, 19, 34)) * ramp(y, 1771, 1785) * (1 - ramp(y, 1797, 1825));
    const outer = ramp(a, 40, 67);
    const dx =
      outer * (jaw * s.jaw + cheek * s.cheek) * Math.sign(x) * 0.5 +
      (oral * s.mouth * x) / 56 +
      (nose * s.nose * x) / 39;
    const dy =
      jaw * (1 - ramp(y, 1722, 1756)) * s.chin +
      oral * (s.base - (s.lip * (y - 1761)) / 25) +
      nose * s.noseLength;
    const dz = nose * s.depth * ramp(z, 150, 176);
    p.setXYZ(i, (x + dx) / 1000, (y - dy) / 1000, (z + dz) / 1000);
  }
  g.computeBoundingBox();
  g.computeBoundingSphere();
}

// Correctives are offsets on the original smile and brow channels. They vanish
// entirely at rest and remain local to the active side of the face.
export function facialFolds(mesh) {
  const g = mesh.geometry,
    p = g.attributes.position;
  const bump = (x) => Math.exp(-x * x);
  const target = (k) => g.morphAttributes.position[mesh.morphTargetDictionary[k]];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * 1000,
      y = p.getY(i) * 1000,
      z = p.getZ(i) * 1000;
    if (y < 1740 || y > 1870 || z < 116) continue;
    const side = x < 0 ? 'Right' : 'Left',
      a = Math.abs(x),
      front = T.MathUtils.smoothstep(z, 116, 149);
    const smile = target('mouthSmile' + side);
    const lift = bump((a - 39) / 13) * bump((y - 1794) / 17) * front;
    const crease = bump((a - 28 + 0.54 * (y - 1775)) / 3.3) * bump((y - 1777) / 19) * front;
    smile.setY(i, smile.getY(i) + 0.0028 * lift);
    smile.setZ(i, smile.getZ(i) + 0.0022 * lift - 0.00125 * crease);
    const brow = target('browDown' + side);
    brow.setZ(i, brow.getZ(i) + front * 0.00093 * bump((a - 6) / 3.4) * bump((y - 1852) / 12));
  }
}

// Split a marked edge once even if its neighbours have different detail levels.
// Cubic Hermite midpoints use the tangent planes at both ends. Leave UV seams,
// weights, vertex order and relative animation deltas on the same topology.
export function refineHead(g) {
  const { position: p, normal: n, skinWeight, skinIndex } = g.attributes;
  const pairs = [],
    ids = new Map(),
    triangles = [],
    count = p.count;
  function split(a, b) {
    if (Math.min(p.getY(a), p.getY(b)) < 1.695) return -1;
    const key = Math.min(a, b) * count + Math.max(a, b);
    if (!ids.has(key)) {
      ids.set(key, count + pairs.length);
      pairs.push([a, b]);
    }
    return ids.get(key);
  }
  const f = g.index.array;
  for (let i = 0; i < f.length; i += 3) {
    const v = [f[i], f[i + 1], f[i + 2]],
      e = v.map((a, j) => split(a, v[(j + 1) % 3]));
    if (e.every((k) => k < 0)) {
      triangles.push(...v);
      continue;
    }
    if (e.every((k) => k >= 0)) {
      const [a, b, c] = v,
        [ab, bc, ca] = e;
      triangles.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    } else {
      // Only pairs with both endpoints above the cut can split.
      const k = e.findIndex((id) => id >= 0),
        c = v[(k + 2) % 3];
      triangles.push(v[k], e[k], c, e[k], v[(k + 1) % 3], c);
    }
  }
  function extend(attr) {
    const size = attr.itemSize,
      data = new attr.array.constructor((count + pairs.length) * size);
    data.set(attr.array);
    pairs.forEach(([a, b], k) => {
      for (let j = 0; j < size; j++)
        data[(count + k) * size + j] = (attr.array[a * size + j] + attr.array[b * size + j]) * 0.5;
    });
    return new T.BufferAttribute(data, size, attr.normalized);
  }
  for (const [key, a] of Object.entries(g.attributes)) g.setAttribute(key, extend(a));
  g.morphAttributes.position = g.morphAttributes.position.map(extend);
  const out = g.attributes,
    va = new T.Vector3(),
    vb = va.clone(),
    chord = va.clone(),
    na = va.clone(),
    nb = va.clone();
  pairs.forEach(([a, b], k) => {
    const i = count + k;
    va.fromBufferAttribute(p, a);
    vb.fromBufferAttribute(p, b);
    na.fromBufferAttribute(n, a);
    nb.fromBufferAttribute(n, b);
    chord.subVectors(vb, va);
    const mid = va.lerp(vb, 0.5);
    if (na.dot(nb) > 0.35)
      mid.addScaledVector(na, -chord.dot(na) * 0.125).addScaledVector(nb, chord.dot(nb) * 0.125);
    out.position.setXYZ(i, mid.x, mid.y, mid.z);
    const joints = new Map();
    for (const j of [a, b])
      for (let m = 0; m < 4; m++) {
        const index = skinIndex.getComponent(j, m);
        joints.set(index, (joints.get(index) ?? 0) + skinWeight.getComponent(j, m));
      }
    const sorted = [...joints].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = sorted.reduce((sum, [, w]) => sum + w, 0);
    for (let m = 0; m < 4; m++) {
      out.skinIndex.setComponent(i, m, sorted[m]?.[0] ?? 0);
      out.skinWeight.setComponent(i, m, (sorted[m]?.[1] ?? 0) / total);
    }
  });
  g.setIndex(triangles);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  const smooth = out.normal.clone();
  g.computeVertexNormals();
  for (let i = 0; i < out.normal.count; i++) {
    na.fromBufferAttribute(smooth, i)
      .normalize()
      .lerp(nb.fromBufferAttribute(out.normal, i), 0.16)
      .normalize();
    out.normal.setXYZ(i, na.x, na.y, na.z);
  }
  // Weld shading normals only at coincident UV splits, never the UVs themselves.
  const duplicates = new Map();
  for (let i = 0; i < out.position.count; i++) {
    if (out.position.getY(i) < 1.695) continue;
    const key = va.fromBufferAttribute(out.position, i).multiplyScalar(1e6).round().toArray().join(',');
    if (!duplicates.has(key)) duplicates.set(key, []);
    duplicates.get(key).push(i);
  }
  for (const list of duplicates.values()) {
    if (list.length === 1) continue;
    na.set(0, 0, 0);
    for (const i of list) na.add(nb.fromBufferAttribute(out.normal, i));
    na.normalize();
    for (const i of list) out.normal.setXYZ(i, na.x, na.y, na.z);
  }
}
