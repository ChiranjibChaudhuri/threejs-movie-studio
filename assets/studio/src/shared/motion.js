import * as T from 'three';
export const ease = (x, a = 0, b = 1) => T.MathUtils.smoothstep(x, a, b);
export const mix = T.MathUtils.lerp;
export function seeded(seed) {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

// Rows are [time, ...values]. Hold endpoints and ease each interval independently.
export function pose(keys, t) {
  const i = keys.findIndex((k) => k[0] >= t);
  if (i < 0) return keys.at(-1).slice(1);
  if (!i) return keys[0].slice(1);
  const a = keys[i - 1],
    b = keys[i],
    f = ease(t, a[0], b[0]);
  return a.slice(1).map((n, j) => mix(n, b[j + 1], f));
}

function hash1D(n, seed = 0) {
  let x = (Math.imul(n | 0, 374761393) + Math.imul(seed | 0, 668265263)) | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177) | 0;
  return ((x ^ (x >>> 16)) >>> 0) / 2147483648 - 1;
}

export function noise1D(x, seed = 0) {
  if (!Number.isFinite(x)) throw Error('noise1D expects a finite number');
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return mix(hash1D(i, seed), hash1D(i + 1, seed), u);
}

export function fbm1D(x, octaves = 3, seed = 0) {
  if (!Number.isFinite(x) || !Number.isInteger(octaves) || octaves < 1 || octaves > 8)
    throw Error('fbm1D expects finite x and octaves in 1..8');
  let sum = 0,
    amp = 0.5,
    freq = 1,
    norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise1D(x * freq, seed + i * 31);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

function cubicBezierY(u, [x1, y1, x2, y2]) {
  const bx = (s) => {
    const c = 1 - s;
    return 3 * c * c * s * x1 + 3 * c * s * s * x2 + s * s * s;
  };
  const by = (s) => {
    const c = 1 - s;
    return 3 * c * c * s * y1 + 3 * c * s * s * y2 + s * s * s;
  };
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) * 0.5;
    if (bx(mid) < u) lo = mid;
    else hi = mid;
  }
  return by((lo + hi) * 0.5);
}

function normalizeCurveKeys(keys) {
  if (!Array.isArray(keys) || !keys.length) throw Error('Expected non-empty curve keys');
  let width = -1;
  return keys.map((row, i) => {
    let time, values, bezier;
    if (Array.isArray(row)) {
      if (row.length < 2) throw Error('Key row needs time and at least one value');
      time = row[0];
      values = row.slice(1);
    } else if (row && typeof row === 'object' && Array.isArray(row.values)) {
      time = row.time ?? row.t ?? row.at;
      values = row.values;
      bezier = row.ease;
    } else {
      throw Error('Invalid curve key at index ' + i);
    }
    if (!Number.isFinite(time) || !values.length || !values.every(Number.isFinite))
      throw Error('Curve keys must contain finite numbers');
    if (width === -1) width = values.length;
    else if (values.length !== width) throw Error('All curve keys must have the same value count');
    if (i && time <= (Array.isArray(keys[i - 1]) ? keys[i - 1][0] : (keys[i - 1].time ?? keys[i - 1].t ?? keys[i - 1].at)))
      throw Error('Curve key times must be strictly increasing');
    if (bezier !== undefined) {
      if (
        !Array.isArray(bezier) ||
        bezier.length !== 4 ||
        !bezier.every(Number.isFinite) ||
        bezier[0] < 0 ||
        bezier[0] > 1 ||
        bezier[2] < 0 ||
        bezier[2] > 1
      )
        throw Error('Invalid cubic-bezier control points at key ' + i);
    }
    return { time, values, bezier };
  });
}

// Richer keyframe evaluator supporting continuous splines and stepped animation.
export function curve(keys, t, { mode = 'catmull', tension = 0.5, stepFps = 12 } = {}) {
  if (!Number.isFinite(t)) throw Error('curve expects finite time');
  if (!['smooth', 'linear', 'catmull', 'bezier', 'step', 'twos'].includes(mode))
    throw Error('Unknown curve mode: ' + mode);
  if (!Number.isFinite(tension) || tension < 0 || tension > 1)
    throw Error('curve tension must be in [0, 1]');
  if (!(Number.isFinite(stepFps) && stepFps > 0)) throw Error('stepFps must be positive');
  const rows = normalizeCurveKeys(keys);
  const query = mode === 'twos' ? Math.floor(t * stepFps) / stepFps : t;
  const i = rows.findIndex((k) => k.time >= query);
  if (i < 0) return rows.at(-1).values.slice();
  if (i === 0) return rows[0].values.slice();
  const a = rows[i - 1],
    b = rows[i];
  const u = (query - a.time) / (b.time - a.time);
  if (mode === 'step') return query >= b.time ? b.values.slice() : a.values.slice();
  if (mode === 'linear') return a.values.map((v, j) => mix(v, b.values[j], u));
  if (mode === 'smooth' || mode === 'twos') {
    const f = u * u * (3 - 2 * u);
    return a.values.map((v, j) => mix(v, b.values[j], f));
  }
  if (mode === 'bezier') {
    const f = cubicBezierY(u, b.bezier ?? a.bezier ?? [0.25, 0.1, 0.25, 1]);
    return a.values.map((v, j) => mix(v, b.values[j], f));
  }
  // Cardinal / Catmull-Rom spline with clamped endpoint tangents.
  const p0 = rows[Math.max(0, i - 2)].values;
  const p3 = rows[Math.min(rows.length - 1, i + 1)].values;
  const u2 = u * u,
    u3 = u2 * u;
  const s = 1 - tension;
  const scale = 1 - s * 0.5;
  return a.values.map((p1, j) => {
    const p2 = b.values[j];
    const m1 = tension * (p2 - p0[j]);
    const m2 = tension * (p3[j] - p1);
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    return h00 * p1 + h10 * m1 * scale + h01 * p2 + h11 * m2 * scale;
  });
}

// Shortest-arc quaternion keyframe interpolation. Rows: [time, qx, qy, qz, qw] or [time, Quaternion].
export function slerpPose(keys, t, out = new T.Quaternion(), mode = 'smooth') {
  if (!Array.isArray(keys) || !keys.length || !Number.isFinite(t))
    throw Error('slerpPose expects non-empty keys and finite time');
  if (!['smooth', 'linear', 'step'].includes(mode)) throw Error('Unknown slerpPose mode: ' + mode);
  const rows = keys.map((row, i) => {
    if (!Array.isArray(row) || !Number.isFinite(row[0]))
      throw Error('Invalid quaternion key at index ' + i);
    if (i && row[0] <= keys[i - 1][0]) throw Error('Quaternion key times must be strictly increasing');
    let q;
    if (row.length === 2 && row[1]?.isQuaternion) q = row[1].clone().normalize();
    else if (row.length === 5 && row.slice(1).every(Number.isFinite))
      q = new T.Quaternion(row[1], row[2], row[3], row[4]).normalize();
    else throw Error('Quaternion key must be [time, Quaternion] or [time, x, y, z, w]');
    return { time: row[0], q };
  });
  const i = rows.findIndex((k) => k.time >= t);
  if (i < 0) return out.copy(rows.at(-1).q);
  if (i === 0) return out.copy(rows[0].q);
  const a = rows[i - 1],
    b = rows[i];
  if (mode === 'step') return out.copy(t >= b.time ? b.q : a.q);
  const u = (t - a.time) / (b.time - a.time);
  const f = mode === 'smooth' ? u * u * (3 - 2 * u) : u;
  return out.copy(a.q).slerp(b.q, f);
}

export function release(root) {
  const resources = new Set();
  root.traverse((o) => {
    if (o.isInstancedMesh) resources.add(o);
    if (o.skeleton) resources.add(o.skeleton);
    if (o.geometry) resources.add(o.geometry);
    if (o.shadow) resources.add(o.shadow);
    for (const m of [o.material].flat().filter(Boolean)) {
      resources.add(m);
      for (const t of Object.values(m)) if (t?.isTexture) resources.add(t);
    }
  });
  resources.forEach((r) => r.dispose());
}
