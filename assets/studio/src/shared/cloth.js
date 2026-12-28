import * as T from 'three';

function collectEdges(geometry, bend = true) {
  const index = geometry.index;
  const pos = geometry.attributes.position;
  if (!index || !pos) throw Error('bakeCloth requires indexed BufferGeometry with position attribute');
  const count = pos.count;
  const seen = new Set();
  const edges = [];
  const adj = new Map();
  const rest = [];
  for (let i = 0; i < count; i++) rest.push(new T.Vector3().fromBufferAttribute(pos, i));

  function addEdge(a, b, k) {
    if (a === b) return;
    const lo = Math.min(a, b),
      hi = Math.max(a, b);
    const key = lo * count + hi;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push([lo, hi, rest[lo].distanceTo(rest[hi]), k]);
  }

  for (let i = 0; i < index.count; i += 3) {
    const tri = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    for (let j = 0; j < 3; j++) {
      const a = tri[j],
        b = tri[(j + 1) % 3],
        opp = tri[(j + 2) % 3];
      addEdge(a, b, 1);
      if (bend) {
        const lo = Math.min(a, b),
          hi = Math.max(a, b);
        const key = lo * count + hi;
        if (!adj.has(key)) adj.set(key, opp);
        else addEdge(adj.get(key), opp, 0.35);
      }
    }
  }
  return { rest, edges };
}

function resolveCollider(p, col) {
  if (col.type === 'sphere') {
    const c = col.center;
    const r = col.radius;
    const dx = p[0] - c.x,
      dy = p[1] - c.y,
      dz = p[2] - c.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < r * r) {
      const d = Math.sqrt(d2) || 1e-6;
      const s = r / d;
      p[0] = c.x + dx * s;
      p[1] = c.y + dy * s;
      p[2] = c.z + dz * s;
    }
  } else if (col.type === 'capsule') {
    const ax = col.a.x,
      ay = col.a.y,
      az = col.a.z;
    const abx = col.b.x - ax,
      aby = col.b.y - ay,
      abz = col.b.z - az;
    const len2 = abx * abx + aby * aby + abz * abz;
    const t =
      len2 > 1e-12
        ? Math.max(0, Math.min(1, ((p[0] - ax) * abx + (p[1] - ay) * aby + (p[2] - az) * abz) / len2))
        : 0;
    const cx = ax + abx * t,
      cy = ay + aby * t,
      cz = az + abz * t;
    const dx = p[0] - cx,
      dy = p[1] - cy,
      dz = p[2] - cz;
    const r = col.radius;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < r * r) {
      const d = Math.sqrt(d2) || 1e-6;
      const s = r / d;
      p[0] = cx + dx * s;
      p[1] = cy + dy * s;
      p[2] = cz + dz * s;
    }
  }
}

// Deterministic fixed-step Verlet/XPBD cloth & strand solver baked into a seekable Float32Array.
// Compatible with WebGL, WebGPU and Cycles (set mesh.userData.deforming = true).
export function bakeCloth({
  geometry,
  pinned = () => false,
  colliders,
  wind,
  gravity = 9.81,
  damping = 0.985,
  stiffness = 0.85,
  iterations = 4,
  bend = true,
  hz = 120,
  seconds,
}) {
  if (!Number.isFinite(seconds) || seconds <= 0 || !Number.isInteger(hz) || hz < 24 || hz > 480)
    throw Error('bakeCloth requires positive seconds and integer hz in 24..480');
  const { rest, edges } = collectEdges(geometry, bend);
  const n = rest.length;
  const steps = Math.ceil(seconds * hz);
  const dt = 1 / hz;
  const dt2 = dt * dt;
  const frames = new Float32Array((steps + 1) * n * 3);

  const cur = new Float32Array(n * 3);
  const prev = new Float32Array(n * 3);
  const isPinned = new Uint8Array(n);
  const tmp = new T.Vector3();
  const pt = [0, 0, 0];

  for (let i = 0; i < n; i++) {
    const r = rest[i];
    const p = pinned(i, r, 0);
    if (p) {
      isPinned[i] = 1;
      const v = p.isVector3 ? p : r;
      cur[i * 3] = prev[i * 3] = v.x;
      cur[i * 3 + 1] = prev[i * 3 + 1] = v.y;
      cur[i * 3 + 2] = prev[i * 3 + 2] = v.z;
    } else {
      cur[i * 3] = prev[i * 3] = r.x;
      cur[i * 3 + 1] = prev[i * 3 + 1] = r.y;
      cur[i * 3 + 2] = prev[i * 3 + 2] = r.z;
    }
  }
  frames.set(cur, 0);

  for (let step = 1; step <= steps; step++) {
    const t = step * dt;
    const cols = colliders ? colliders(t) : [];
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      const pinVal = pinned(i, rest[i], t);
      if (pinVal) {
        isPinned[i] = 1;
        const v = pinVal.isVector3 ? pinVal : rest[i];
        cur[o] = prev[o] = v.x;
        cur[o + 1] = prev[o + 1] = v.y;
        cur[o + 2] = prev[o + 2] = v.z;
        continue;
      }
      isPinned[i] = 0;
      const x = cur[o],
        y = cur[o + 1],
        z = cur[o + 2];
      const vx = (x - prev[o]) * damping;
      const vy = (y - prev[o + 1]) * damping;
      const vz = (z - prev[o + 2]) * damping;
      let ax = 0,
        ay = -gravity,
        az = 0;
      if (wind) {
        tmp.set(x, y, z);
        const f = wind(tmp, t);
        if (f) {
          ax += f.x;
          ay += f.y;
          az += f.z;
        }
      }
      prev[o] = x;
      prev[o + 1] = y;
      prev[o + 2] = z;
      cur[o] = x + vx + ax * dt2;
      cur[o + 1] = y + vy + ay * dt2;
      cur[o + 2] = z + vz + az * dt2;
    }

    for (let it = 0; it < iterations; it++) {
      for (const [a, b, len, k] of edges) {
        const pa = isPinned[a],
          pb = isPinned[b];
        if (pa && pb) continue;
        const oa = a * 3,
          ob = b * 3;
        const dx = cur[ob] - cur[oa],
          dy = cur[ob + 1] - cur[oa + 1],
          dz = cur[ob + 2] - cur[oa + 2];
        const d = Math.hypot(dx, dy, dz);
        if (d < 1e-8) continue;
        const diff = ((d - len) / d) * stiffness * k;
        if (pa) {
          cur[ob] -= dx * diff;
          cur[ob + 1] -= dy * diff;
          cur[ob + 2] -= dz * diff;
        } else if (pb) {
          cur[oa] += dx * diff;
          cur[oa + 1] += dy * diff;
          cur[oa + 2] += dz * diff;
        } else {
          const half = diff * 0.5;
          cur[oa] += dx * half;
          cur[oa + 1] += dy * half;
          cur[oa + 2] += dz * half;
          cur[ob] -= dx * half;
          cur[ob + 1] -= dy * half;
          cur[ob + 2] -= dz * half;
        }
      }
      if (cols?.length) {
        for (let i = 0; i < n; i++) {
          if (isPinned[i]) continue;
          const o = i * 3;
          pt[0] = cur[o];
          pt[1] = cur[o + 1];
          pt[2] = cur[o + 2];
          for (const col of cols) resolveCollider(pt, col);
          cur[o] = pt[0];
          cur[o + 1] = pt[1];
          cur[o + 2] = pt[2];
        }
      }
    }
    frames.set(cur, step * n * 3);
  }

  return {
    hz,
    seconds,
    vertices: n,
    sample(time, targetGeometry = geometry) {
      if (!Number.isFinite(time)) throw Error('cloth.sample expects finite time');
      const pos = targetGeometry.attributes.position;
      if (pos.count !== n) throw Error('Target geometry vertex count does not match baked cloth');
      const f = Math.max(0, Math.min(steps, time * hz));
      const f0 = Math.floor(f),
        f1 = Math.ceil(f);
      const alpha = f - f0;
      const o0 = f0 * n * 3,
        o1 = f1 * n * 3;
      const dst = pos.array;
      for (let i = 0; i < n * 3; i++) {
        dst[i] = frames[o0 + i] + (frames[o1 + i] - frames[o0 + i]) * alpha;
      }
      pos.needsUpdate = true;
      targetGeometry.computeVertexNormals();
      targetGeometry.computeBoundingBox();
      targetGeometry.computeBoundingSphere();
      return targetGeometry;
    },
  };
}
