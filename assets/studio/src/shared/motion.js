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
