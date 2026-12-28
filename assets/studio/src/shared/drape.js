import { Vector3, MathUtils } from 'three';

// Bake in metres at a fixed rate, independent of both display fps and shutter.
// A single column is a strand. Several columns add shear and cross constraints.
// Each driver sample supplies an attachment transform and optional body spheres.
export function bakeDrape({
  rest,
  columns,
  drivers,
  hz = 72,
  drag = 5,
  stiffness = 15,
  wind = new Vector3(),
  floor = 0,
}) {
  if (
    !Number.isSafeInteger(columns) ||
    columns < 1 ||
    rest.length % columns ||
    rest.length < columns * 2 ||
    !drivers.length ||
    ![hz, drag, stiffness, floor].every(Number.isFinite) ||
    hz <= 0 ||
    drag < 0 ||
    stiffness < 0
  )
    throw Error('Invalid drape settings');
  const rows = rest.length / columns,
    n = rest.length,
    dt = 1 / hz;
  const edges = [];
  function join(i, j, k) {
    edges.push({ i, j, k, d: rest[i].distanceTo(rest[j]) });
  }
  for (let i = columns; i < n; i++) {
    const col = i % columns;
    join(i, i - columns, 1);
    if (col) join(i, i - 1, 0.94);
    if (i >= columns * 2) join(i, i - columns * 2, 0.32);
    if (col) join(i, i - columns - 1, 0.54);
    if (col + 1 < columns) join(i, i - columns + 1, 0.54);
  }
  const p = rest.map(() => new Vector3()),
    old = p.map((v) => v.clone()),
    target = p.map((v) => v.clone());
  const tmp = new Vector3(),
    v = new Vector3(),
    cache = new Float32Array(n * drivers.length * 3);
  const damping = Math.exp(-drag * dt);
  for (const [frame, { position, quaternion, spheres = [], offsetZ = 0 }] of drivers.entries()) {
    for (let i = 0; i < n; i++) {
      const q = target[i].copy(rest[i]).applyQuaternion(quaternion).add(position);
      q.z += offsetZ;
      if (!frame || i < columns) {
        p[i].copy(q);
        old[i].copy(q);
        continue;
      }
      v.subVectors(p[i], old[i])
        .multiplyScalar(damping)
        .clampLength(0, 9 * dt);
      old[i].copy(p[i]);
      const t = Math.floor(i / columns) / (rows - 1);
      p[i].add(v).addScaledVector(wind, dt * dt * (0.9 + 0.26 * Math.sin(frame * dt * 5 - t * 3)));
      p[i].y -= 9.81 * dt * dt;
      // Preserve the comb direction near a hair root or the break of a sash.
      p[i].lerp(q, Math.min(0.45, stiffness * dt * dt * (1 + 8 * (1 - t) ** 3)));
    }
    for (let k = 0; k < 5; k++) {
      for (const { i, j, d, k: gain } of edges) {
        tmp.subVectors(p[i], p[j]);
        const free = j >= columns;
        tmp.multiplyScalar((1 - d / Math.max(1e-9, tmp.length())) * gain * (free ? 0.5 : 1));
        p[i].sub(tmp);
        if (free) p[j].add(tmp);
      }
      for (let i = columns; i < n; i++) {
        for (const { center, radius } of spheres) {
          tmp.subVectors(p[i], center);
          tmp.z -= offsetZ;
          const d = tmp.lengthSq();
          if (d < radius * radius) {
            if (!d) tmp.set(1, 0, 0);
            p[i].copy(center).add(tmp.setLength(radius));
            p[i].z += offsetZ;
          }
        }
        p[i].y = Math.max(floor, p[i].y);
      }
    }
    for (let i = 0; i < n; i++) {
      const index = 3 * (frame * n + i);
      p[i].toArray(cache, index);
      cache[index + 2] -= offsetZ;
    }
  }
  return {
    rows,
    columns,
    sample(time, out = p.map(() => new Vector3())) {
      if (!Number.isFinite(time)) throw Error('Invalid drape time');
      const t = MathUtils.clamp(time * hz, 0, drivers.length - 1);
      const a = Math.floor(t),
        b = Math.ceil(t);
      for (let i = 0; i < n; i++)
        out[i].fromArray(cache, 3 * (a * n + i)).lerp(tmp.fromArray(cache, 3 * (b * n + i)), t - a);
      return out;
    },
  };
}
