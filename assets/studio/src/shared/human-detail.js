import { motionTrack } from './human-motion.js';

export function segments(detail, base, min = 3) {
  if (!['draft', 'standard', 'high'].includes(detail)) throw Error('Invalid human detail');
  return Math.max(min, Math.round(base * { draft: 0.65, standard: 1, high: 1.65 }[detail]));
}

// Preserve the profile knots and sharp two-point trim. Curve across three
// or more rings to round silhouettes instead of subdividing flat triangles.
export function smoothProfile(rows, steps = 3) {
  if (!Number.isInteger(steps) || steps < 1) throw Error('Invalid profile density');
  if (rows.length < 3 || steps === 1) return rows;
  const width = Math.max(...rows.map((row) => row.length));
  const curve = motionTrack(rows.map((r) => r.concat(Array(width - r.length).fill(0))));
  const rings = [];
  for (let i = 0; i < rows.length - 1; i++) {
    const y = rows[i][0];
    for (let k = 0; k < steps; k++) {
      const h = y + ((rows[i + 1][0] - y) * k) / steps;
      rings.push([h, ...curve(h)]);
    }
  }
  return [...rings, rows.at(-1)];
}
export function meshStats(root) {
  let triangles = 0,
    meshes = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry;
    triangles += ((g.index ?? g.attributes.position).count / 3) * (o.isInstancedMesh ? o.count : 1);
    meshes++;
  });
  return { triangles, meshes };
}
