import * as T from 'three';
import { ease } from './motion.js';

// Split the front surface along the lip seam in calibrated image space.
// Duplicate only the opening, retaining the original rest pose and weights.
// A folded strip inside the split follows both sides during smiles and yaw.
export function openMuzzle(skin) {
  const g = skin.geometry,
    { position, uv } = g.attributes;
  const [sx, sy] = skin.userData.frontUVScale;
  const channels = Object.entries(g.attributes);
  const data = Object.fromEntries(channels.map(([name]) => [name, []]));
  const x = (i) => (uv.getX(i) * 1254) / sx - 632;
  const y = (i) => (uv.getY(i) * 1254) / sy;
  const seam = (dx) => 212.7 + 1.1 * Math.sin((dx * Math.PI) / 38) ** 2 - 4 * (dx / 44) ** 4;
  const signed = (i) => y(i) - seam(x(i));
  const mask = (dx) => 1 - ease(Math.abs(dx), 3, 38);
  const delta = new Array(position.count * 3).fill(0);
  for (let i = 0; i < position.count; i++) {
    if (position.getZ(i) < 0.11 || Math.abs(x(i)) > 85 || y(i) < 180 || y(i) > 266) continue;
    const weight = mask(x(i)) * Number(signed(i) > 0) * (1 - ease(y(i), 230, 264));
    delta[i * 3 + 1] = -0.019 * weight;
    delta[i * 3 + 2] = -0.006 * weight;
  }
  function vertex(i, j, t, openness, depth, tint) {
    const id = delta.length / 3;
    for (const [name, attr] of channels) {
      const values = data[name],
        size = attr.itemSize;
      for (let k = 0; k < size; k++) {
        const a = attr.getComponent(i, k),
          b = attr.getComponent(j, k);
        let value = T.MathUtils.lerp(a, b, t);
        if (name === 'skinIndex') value = a;
        if (name === 'position' && k === 2) value -= depth;
        if (tint && name === 'color') value = tint[k];
        if (tint && name === 'uv') value = 0.005;
        values.push(value);
      }
    }
    delta.push(0, -0.019 * openness, -0.006 * openness);
    return id;
  }
  const cuts = new Map(),
    triangles = [],
    faces = g.index.array;
  function split(i, j) {
    const key = Math.min(i, j) * position.count + Math.max(i, j);
    if (!cuts.has(key)) {
      const t = signed(i) / (signed(i) - signed(j));
      const dx = T.MathUtils.lerp(x(i), x(j), t),
        w = mask(dx);
      const tongue = 1 - ease(Math.abs(dx), 12, 32);
      const rows = [vertex(i, j, t, 0, 0), vertex(i, j, t, w, 0)];
      for (const [v, z, color] of [
        [0, 0, [0.024, 0.008, 0.007]],
        [0.38, 0.011, [0.007, 0.002, 0.004]],
        [0.67, 0.006, [0.033 + 0.117 * tongue, 0.009 + 0.024 * tongue, 0.012 + 0.031 * tongue]],
        [1, 0, [0.046, 0.014, 0.012]],
      ]) {
        rows.push(vertex(i, j, t, w * v, z * w, color));
      }
      cuts.set(key, rows);
    }
    return cuts.get(key);
  }
  for (let k = 0; k < faces.length; k += 3) {
    const ids = [faces[k], faces[k + 1], faces[k + 2]];
    if (
      !ids.some((i) => position.getZ(i) > 0.12 && Math.abs(x(i)) < 51 && Math.abs(y(i) - 212) < 22) ||
      !ids.some((i) => signed(i) > 0) ||
      !ids.some((i) => signed(i) <= 0)
    ) {
      triangles.push(...ids);
      continue;
    }
    const halves = [[], []],
      edges = [];
    for (let n = 0; n < 3; n++) {
      const i = ids[n],
        j = ids[(n + 1) % 3],
        side = Number(signed(i) > 0);
      halves[side].push(i);
      if (side === Number(signed(j) > 0)) continue;
      const row = split(i, j);
      edges[side] = row;
      halves[0].push(row[0]);
      halves[1].push(row[1]);
    }
    for (const poly of halves)
      for (let j = 2; j < poly.length; j++) triangles.push(poly[0], poly[j - 1], poly[j]);
    const [left, right] = edges;
    for (let j = 2; j < 5; j++)
      triangles.push(left[j], right[j + 1], right[j], left[j], left[j + 1], right[j + 1]);
  }
  if (!cuts.size) throw Error('No lip seam found on the calibrated actor');
  for (const [name, attr] of channels) {
    const count = attr.itemSize * attr.count;
    const values = new attr.array.constructor(count + data[name].length);
    if (attr.isInterleavedBufferAttribute) {
      for (let i = 0; i < attr.count; i++)
        for (let k = 0; k < attr.itemSize; k++)
          values[i * attr.itemSize + k] = attr.array[i * attr.data.stride + attr.offset + k];
    } else values.set(attr.array);
    values.set(data[name], count);
    g.setAttribute(name, new T.BufferAttribute(values, attr.itemSize, attr.normalized));
  }
  g.setIndex(triangles);
  const jaw = new T.Float32BufferAttribute(delta, 3);
  jaw.name = 'jaw';
  return { jaw, cuts: [...cuts.values()] };
}
