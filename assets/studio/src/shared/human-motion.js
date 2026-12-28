// Random-access animation. All positions and poles use one coordinate system.
// A row is [time, channel0, channel1, ...]. Time can be seconds or source frames.
import { Vector3 } from 'three';

export function motionTrack(rows) {
  if (
    !Array.isArray(rows) ||
    rows.length < 2 ||
    !Array.isArray(rows[0]) ||
    rows[0].length < 2 ||
    rows.some(
      (r, i) =>
        !Array.isArray(r) ||
        r.length !== rows[0].length ||
        !r.every(Number.isFinite) ||
        (i > 0 && r[0] <= rows[i - 1][0]),
    )
  )
    throw Error('Expected increasing finite keys of equal width');
  const last = rows.length - 1;
  // Shape preserving cubic Hermite interpolation. Contacts, holds and reversals
  // have zero tangent, but a key inside a continuing movement carries velocity.
  const slopes = rows.map((row, i) =>
    row.map((v, j) => {
      if (i === 0 || i === last || !j) return 0;
      const l = row[0] - rows[i - 1][0],
        r = rows[i + 1][0] - row[0];
      const a = (v - rows[i - 1][j]) / l,
        b = (rows[i + 1][j] - v) / r;
      if (a * b <= 0) return 0;
      return (3 * (l + r)) / ((2 * r + l) / a + (r + 2 * l) / b);
    }),
  );
  return (time) => {
    if (!Number.isFinite(time)) throw Error('Expected finite sample time');
    if (time <= rows[0][0]) return rows[0].slice(1);
    if (time >= rows[last][0]) return rows[last].slice(1);
    let i = 0;
    while (rows[i + 1][0] < time) i++;
    const a = rows[i],
      b = rows[i + 1],
      h = b[0] - a[0],
      u = (time - a[0]) / h,
      v = 1 - u;
    return a
      .slice(1)
      .map(
        (x, j) =>
          x +
          (b[j + 1] - x) * u * u * (3 - 2 * u) +
          h * u * v * (v * slopes[i][j + 1] - u * slopes[i + 1][j + 1]),
      );
  };
}

// [time, forward, clearance, pitch, optional lateral]. Equal ground keys lock
// the sole. Different ground keys form an implicit step unless explicitly slid.
export function footTrack(rows, { minLift = 0.035, maxLift = 0.115, slide = false } = {}) {
  const sample = motionTrack(rows);
  if (
    rows.some((r) => r[2] < 0 || r.length < 4 || r.length > 5) ||
    !(minLift > 0 && maxLift >= minLift)
  )
    throw Error('Invalid foot track');
  return (time) => {
    const foot = sample(time);
    const j = rows.findIndex((r) => r[0] > time);
    if (slide || j < 1) return foot;
    const a = rows[j - 1],
      b = rows[j];
    if (a[2] !== 0 || b[2] !== 0) return foot;
    const dx = b[1] - a[1],
      travel = Math.hypot(dx, (b[4] ?? 0) - (a[4] ?? 0));
    if (travel === 0) return foot;
    const u = (time - a[0]) / (b[0] - a[0]),
      arch = 16 * u * u * (1 - u) * (1 - u);
    foot[1] = Math.min(maxLift, minLift + 0.14 * travel) * arch;
    foot[2] -= Math.sign(dx) * 0.32 * Math.sin(2 * Math.PI * u) * arch;
    return foot;
  };
}

// Keep the root low enough for both legs. offsets are rotated hip sockets
// relative to the pelvis. Unreachable horizontal spans remain measurable.
export function fitPelvis(root, legs, reach) {
  const fitted = root.clone();
  for (const { offset, ankle } of legs) {
    const span2 = (root.x + offset.x - ankle.x) ** 2 + (root.z + offset.z - ankle.z) ** 2;
    const limit = ankle.y - offset.y + Math.sqrt(Math.max(0, reach ** 2 - span2));
    if (span2 <= reach ** 2) fitted.y = Math.min(fitted.y, limit);
  }
  return fitted;
}

// Pole is a direction, not a world-space point. Report residual so tools can
// distinguish a clamped wrist from a genuine hit or a boot that missed a lock.
export function solveLimb(start, target, pole, upper, lower) {
  if (!(upper > 0 && lower > 0 && Number.isFinite(upper + lower)))
    throw Error('Invalid limb lengths');
  const axis = target.clone().sub(start),
    distance = axis.length();
  if (distance < 1e-9) axis.set(0, -1, 0);
  else axis.divideScalar(distance);
  const eps = Math.min(0.00015, upper * 0.01, lower * 0.01);
  const d = Math.max(Math.abs(upper - lower) + eps, Math.min(distance, upper + lower - eps));
  const normal = pole.clone().addScaledVector(axis, -pole.dot(axis));
  if (normal.lengthSq() < 1e-10) {
    normal.copy(Math.abs(axis.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1));
    normal.addScaledVector(axis, -normal.dot(axis));
  }
  const along = (upper ** 2 - lower ** 2 + d * d) / (2 * d);
  const joint = start
    .clone()
    .addScaledVector(axis, along)
    .addScaledVector(normal.normalize(), Math.sqrt(Math.max(0, upper ** 2 - along ** 2)));
  const end = start.clone().addScaledVector(axis, d);
  return { joint, end, residual: end.distanceTo(target) };
}

// Evaluate weight transfer ahead of lift, with separate trunk, hip and gaze
// timing. No previous-frame state, so transitions and out-of-order rendering agree.
export function weightShift(tracks, t, { lead = 2, stance = 0.04 } = {}) {
  const [x, , lean, yaw, pitch] = tracks.body(t);
  const future = tracks.body(t + lead),
    past = tracks.body(t - lead);
  const load = (time) =>
    Math.min(1, tracks.toe(time)[1] * 10) - Math.min(1, tracks.heel(time)[1] * 10);
  const side = (load(t + lead) + 2 * load(t) + load(t - lead)) * 0.25;
  const velocity = (future[0] - past[0]) * 0.5;
  return {
    lateral: stance * side,
    roll: 0.078 * side,
    hips: -0.46 * yaw - 0.24 * (future[3] - yaw),
    lean: lean + 0.19 * (past[2] - lean) + 0.095 * velocity,
    pitch: pitch + 0.28 * (future[4] - pitch),
    turn: 0.23 * (future[3] - past[3]),
    trail: Math.max(-0.22, Math.min(0.22, past[0] - x)),
  };
}
