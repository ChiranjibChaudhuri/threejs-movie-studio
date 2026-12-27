import * as T from 'three';
import { ease, mix } from './motion.js';
const { sin, cos, PI, sqrt, hypot } = Math,
  tau = 2 * PI;
export const V = T.Vector3;
export const step = 2 / 3,
  first = 0.18,
  stride = 0.566,
  cycle = 2 * step;
export const route = (x, z = 0) =>
  0.119 * x + 0.039 * sin(x * 1.1) + 0.013 * sin(x * 3.05) + 0.009 * cos(3 * z + x * 0.4);
export const trail = (x, z) => {
  const side = Math.abs(z),
    away = ease(side, 0.29, 1.35);
  return (
    route(x, z) +
    away *
      (0.084 * sin(2.1 * x + z) * cos(2.5 * z + 0.81 * x) +
        0.038 * sin(5.4 * x + 3 * z) +
        0.013 * sin(9 * x - 8 * z) +
        0.088 * cos(0.8 * x - 1.9 * z) +
        (z < 0 ? 0.093 : -0.035)) -
    (z > 0
      ? 0.35 * Math.pow(Math.max(0, z - 0.695), 1.41)
      : Math.min(6.1, 0.355 * Math.pow(Math.max(0, side - 1.38 - 0.23 * cos(0.93 * x)), 1.53)))
  );
};
export const pitch = (x, z) => Math.atan2(route(x + 0.14, z) - route(x - 0.14, z), 0.28);
export const phase = (t) => (t - first) / cycle;
export const signs = [1, -1];
function place(t, side, pole) {
  const s = side * (pole ? -1 : 1);
  const basis = phase(t) - (s === 1 ? 0 : 0.5),
    k = Math.floor(basis),
    p = basis - k;
  const support = pole ? 0.521 : 0.5625;
  const swing = T.MathUtils.clamp((p - support) / (1 - support), 0, 1);
  const v = ease(swing),
    lift = sin(PI * swing);
  const x0 = (2 * k + (s === 1 ? 0 : 1) + 0.5) * stride + (pole ? 0.123 : 0),
    x = x0 + 2 * stride * v;
  const z = side * ((pole ? 0.354 : 0.105) + (pole ? 0.047 : 0.014) * lift);
  if (pole) {
    const tip = new V(x, trail(x, z) + 0.143 * lift, z);
    return { p, tip, grounded: !swing };
  }
  const roll = ease(p, 0.453, 0.578) * (1 - ease(p, 0.605, 0.865)),
    heel = ease(p, 0.855, 0.96) * (1 - ease(p, 0.96, 1));
  const base = pitch(x, z),
    a = base - 0.46 * roll + 0.153 * heel;
  const h = 0.098,
    dx = 0.193;
  const ankle = new V(
    x + dx * (cos(base) - cos(a)) + h * (sin(base) - sin(a)),
    trail(x, z) + h + dx * (sin(base) - sin(a)) + 0.091 * lift + 0.048 * heel,
    z,
  );
  return { p, ankle, a, grounded: p < 0.453, base, swing };
}
export function trek(t) {
  const g = phase(t),
    w = tau * g;
  const x = ((t - first) * stride) / step - 0.012 * sin(w * 2);
  const pelvis = new V(x, route(x) + 0.876 - 0.032 * cos(2 * w - 0.42), 0.034 * sin(w - 0.16));
  const feet = signs.map((s) => place(t, s, false));
  const hands = signs.map((s) => {
    const { tip, p, grounded } = place(t, s, true);
    // A fixed-length trekking pole pivots about the planted carbide tip.
    const dx = 0.323 + 0.162 * cos(tau * p - 0.08),
      z = s * (0.32 + 0.021 * sin(tau * p));
    const xg = x + dx,
      length = 1.117;
    const grip = new V(xg, tip.y + sqrt(length * length - (xg - tip.x) ** 2 - (z - tip.z) ** 2), z);
    return { grip, tip, p, grounded };
  });
  return {
    w,
    pelvis,
    feet,
    hands,
    lean: -0.207 + 0.024 * sin(w * 2 + 0.8),
    twist: 0.107 * cos(w - 0.11),
  };
}
