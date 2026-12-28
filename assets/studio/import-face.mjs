import { Vector3 } from 'three';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Three points on the scan in OBJ coordinates. "left" is the viewer's left.
// No texture or UVs are needed. Keep the foremost triangle at each sample.
export function projectFace(obj, { left, right, chin }, size = 81) {
  const point = (p) => {
    if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite))
      throw Error('Expected XYZ landmarks');
    return new Vector3(...p);
  };
  const a = point(left),
    b = point(right),
    c = point(chin);
  const origin = a.clone().lerp(b, 0.5);
  const span = a.distanceTo(b),
    x = b.clone().sub(a).normalize();
  const z = x.clone().cross(origin.clone().sub(c)).normalize();
  const y = z.clone().cross(x),
    rise = origin.clone().sub(c).dot(y);
  if (!span || rise / span < 0.85 || rise / span > 3.5)
    throw Error('Degenerate eye and chin landmarks');
  const grid = new Float64Array(size * size).fill(-Infinity);
  const verts = [];
  function raster(p, q, r) {
    if (!p || !q || !r) throw Error('Missing OBJ vertex');
    const x0 = Math.max(0, Math.ceil(Math.min(p.x, q.x, r.x))),
      x1 = Math.min(size - 1, Math.max(p.x, q.x, r.x));
    if (x0 > x1) return;
    const y0 = Math.max(0, Math.ceil(Math.min(p.y, q.y, r.y))),
      y1 = Math.min(size - 1, Math.max(p.y, q.y, r.y));
    if (y0 > y1) return;
    const dx = q.x - p.x,
      dy = q.y - p.y,
      ex = r.x - p.x,
      ey = r.y - p.y,
      det = dx * ey - dy * ex;
    if (Math.abs(det) < 1e-10) return;
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const u = ((i - p.x) * ey - (j - p.y) * ex) / det,
          v = ((j - p.y) * dx - (i - p.x) * dy) / det;
        if (u >= -1e-8 && v >= -1e-8 && u + v <= 1.00000001) {
          const k = j * size + i;
          grid[k] = Math.max(grid[k], p.z + u * (q.z - p.z) + v * (r.z - p.z));
        }
      }
  }
  for (const line of obj.split('\n')) {
    if (!/^\s*[vf]\s/.test(line)) continue;
    const [tag, ...args] = line.trim().split(/\s+#/)[0].split(/\s+/);
    if (tag === 'v') {
      const p = point(args.slice(0, 3).map(Number)).sub(origin);
      verts.push(
        new Vector3(
          (0.5 + p.dot(x) / span / 2.4) * (size - 1),
          (0.4 - (0.55 * p.dot(y)) / rise) * (size - 1),
          p.dot(z) / span,
        ),
      );
    } else {
      const poly = args.map((token) => {
        const n = Number(token.split('/')[0]);
        return verts[n < 0 ? verts.length + n : n - 1];
      });
      for (let i = 2; i < poly.length; i++) raster(poly[0], poly[i - 1], poly[i]);
    }
  }
  return grid;
}

export function importFace(obj, landmarks) {
  const size = 81,
    grid = projectFace(obj, landmarks, size);
  if (
    !Number.isFinite(grid[32 * size + 40]) ||
    grid.filter(Number.isFinite).length < 0.4 * size * size
  )
    throw Error('Insufficient facial coverage. Check landmarks.');
  return {
    version: 1,
    size,
    depth: Array.from(grid, (v) =>
      Number.isFinite(v) ? Math.round(Math.max(-1.6, Math.min(0.8, v)) * 10000) : null,
    ),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [obj, config, out] = process.argv.slice(2);
  if (!out) throw Error('Usage: node import-face.mjs scan.obj landmarks.json media/face.json');
  const result = importFace(readFileSync(obj, 'utf8'), JSON.parse(readFileSync(config, 'utf8')));
  writeFileSync(out, JSON.stringify(result) + '\n', { flag: 'wx' });
}
