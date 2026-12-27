import * as T from 'three';
import { skyRadiance } from './daylight.js';

// WebGPU rays hit actual vertices. Evaluate phase from rest, with no accumulated time step.
export function traceWind(scene, day) {
  const plants = [];
  scene.traverse((o) => {
    const a = o.material?.userData.bend;
    if (!a) return;
    const p = o.geometry.attributes.position;
    plants.push({
      a: a * day.wind,
      p,
      g: o.geometry,
      rest: p.array.slice(),
      s: o.geometry.attributes.sway.array,
    });
  });
  return (t) => {
    for (const { a, p, g, rest, s } of plants) {
      const dst = p.array;
      for (let i = 0, j = 0; i < rest.length; i += 3, j++) {
        const x = rest[i],
          y = rest[i + 1],
          z = rest[i + 2];
        const v =
          Math.sin(t * 2.13 - 0.94 * x + 1.74 * z) + 0.42 * Math.sin(t * 4.16 + 3.5 * z + 1.23 * x);
        const b =
          (v * s[j] +
            0.47 * Math.sin(t * 1.03 - 0.33 * x + 0.46 * z) * Math.max(0, Math.min(3, y - 0.45))) *
          a;
        dst[i] = x + b;
        dst[i + 1] = y - 0.16 * Math.abs(b);
        dst[i + 2] = z + 0.24 * b;
      }
      p.needsUpdate = true;
      g.computeVertexNormals();
    }
  };
}
export function traceSky(day, noise) {
  const w = 512,
    h = 256,
    rgb = new Float32Array(w * h * 4);
  for (let i = 0; i < h; i++)
    for (let j = 0; j < w; j++) {
      const a = ((j + 0.5) / w - 0.5) * Math.PI * 2,
        b = ((i + 0.5) / h - 0.5) * Math.PI;
      const c = skyRadiance(
        day,
        [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)],
        noise,
      );
      rgb.set([...c.toArray(), 1], 4 * (i * w + j));
    }
  const map = new T.DataTexture(rgb, w, h, T.RGBAFormat, T.FloatType);
  map.mapping = T.EquirectangularReflectionMapping;
  map.needsUpdate = true;
  return map;
}
