import { Vector3, Quaternion, Euler, MathUtils } from 'three';

export const positionOf = (node) => node.getWorldPosition(new Vector3());
export function orient(node, world = new Quaternion()) {
  node.quaternion.copy(node.parent.getWorldQuaternion(new Quaternion()).invert().multiply(world));
}

// Two rigid links, uniform unit scale, bind pose axes from each child's offset.
// The pole is a world-space direction. Clamp beyond reach without stretching.
export function twoBone(root, hinge, end, target, pole) {
  const start = positionOf(root),
    axis = target.clone().sub(start);
  const a = hinge.position.length(),
    b = end.position.length();
  if (![a, b, axis.lengthSq(), pole.lengthSq()].every(Number.isFinite) || Math.min(a, b) < 1e-6)
    throw Error('Invalid two-link chain or target');
  const d = MathUtils.clamp(axis.length(), Math.abs(a - b) + 1e-7, a + b - 1e-7);
  if (axis.lengthSq() < 1e-16) axis.set(0, -1, 0);
  else axis.normalize();
  const bend = pole.clone().addScaledVector(axis, -axis.dot(pole));
  if (bend.lengthSq() < 1e-12)
    bend.crossVectors(axis, Math.abs(axis.y) < 0.8 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0));
  const along = (a * a - b * b + d * d) / (2 * d);
  const first = axis
    .clone()
    .multiplyScalar(along)
    .addScaledVector(bend.normalize(), Math.sqrt(Math.max(0, a * a - along * along)));
  const second = axis.multiplyScalar(d).sub(first);
  for (const [link, offset, ray] of [
    [root, hinge.position, first],
    [hinge, end.position, second],
  ]) {
    orient(link, new Quaternion().setFromUnitVectors(offset.clone().normalize(), ray.normalize()));
  }
  return positionOf(end).distanceTo(target);
}

// Pre-integrated follow-through. Sampling at fractional shutter times or
// revisiting a frame never advances the simulation.
export function springTrack(goal, seconds, { hz = 240, frequency = 3, damping = 0.58 } = {}) {
  const omega = 2 * Math.PI * frequency,
    values = [goal(0)];
  let velocity = 0;
  for (let i = 1; i <= Math.ceil(seconds * hz); i++) {
    const x = values.at(-1);
    velocity += (omega * omega * (goal(i / hz) - x) - 2 * damping * omega * velocity) / hz;
    values.push(x + velocity / hz);
  }
  return (t) => {
    const f = MathUtils.clamp(t * hz, 0, values.length - 1),
      j = Math.floor(f);
    return MathUtils.lerp(values[j], values[Math.ceil(f)], f - j);
  };
}

// Pre-integrated 3D vector spring for tails, ears, props and camera follow.
export function springTrack3D(goal, seconds, { hz = 240, frequency = 3, damping = 0.58 } = {}) {
  if (!(seconds > 0) || !Number.isFinite(seconds) || !(hz > 0) || !(frequency > 0))
    throw Error('springTrack3D requires positive seconds, hz and frequency');
  const omega = 2 * Math.PI * frequency;
  const omega2 = omega * omega;
  const damp = 2 * damping * omega;
  const steps = Math.ceil(seconds * hz);
  const data = new Float32Array((steps + 1) * 3);
  const p = new Vector3().copy(goal(0));
  const v = new Vector3();
  const g = new Vector3();
  data.set([p.x, p.y, p.z], 0);
  for (let i = 1; i <= steps; i++) {
    g.copy(goal(i / hz));
    v.x += (omega2 * (g.x - p.x) - damp * v.x) / hz;
    v.y += (omega2 * (g.y - p.y) - damp * v.y) / hz;
    v.z += (omega2 * (g.z - p.z) - damp * v.z) / hz;
    p.x += v.x / hz;
    p.y += v.y / hz;
    p.z += v.z / hz;
    data.set([p.x, p.y, p.z], i * 3);
  }
  return (t, out = new Vector3()) => {
    const f = MathUtils.clamp(t * hz, 0, steps);
    const a = Math.floor(f) * 3;
    const b = Math.ceil(f) * 3;
    const alpha = f - Math.floor(f);
    return out.set(
      MathUtils.lerp(data[a], data[b], alpha),
      MathUtils.lerp(data[a + 1], data[b + 1], alpha),
      MathUtils.lerp(data[a + 2], data[b + 2], alpha),
    );
  };
}

// Distribute a look-at rotation smoothly across a chain of joints (e.g. chest, neck, head).
// Rest orientations are captured once so every seek resets cleanly without drift.
export function lookChain(
  joints,
  { weights, yawLimit = 0.6, pitchLimit = 0.45, forward = new Vector3(0, 0, 1) } = {},
) {
  if (!Array.isArray(joints) || !joints.length) throw Error('lookChain requires at least one joint');
  if (!(yawLimit > 0) || !(pitchLimit > 0)) throw Error('lookChain limits must be positive');
  const raw = weights ?? joints.map((_, i) => i + 1);
  if (raw.length !== joints.length || raw.some((w) => !Number.isFinite(w) || w < 0))
    throw Error('lookChain weights must match joints and be non-negative');
  const sum = raw.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) throw Error('lookChain weights must sum to a positive number');
  const norm = raw.map((w) => w / sum);
  const rest = joints.map((j) => j.quaternion.clone());
  const fwd = forward.clone().normalize();
  const dir = new Vector3();
  const delta = new Quaternion();
  const euler = new Euler();
  const refYaw = Math.atan2(fwd.x, fwd.z);
  const refPitch = Math.atan2(fwd.y, Math.hypot(fwd.x, fwd.z));
  return (worldTarget, amount = 1) => {
    const k = MathUtils.clamp(amount, 0, 1);
    joints.forEach((j, i) => j.quaternion.copy(rest[i]));
    let lastYaw = 0,
      lastPitch = 0,
      limited = false;
    joints.forEach((joint, i) => {
      joint.updateWorldMatrix(true, false);
      joint.worldToLocal(dir.copy(worldTarget));
      const d = dir.length();
      if (d < 1e-6) return;
      const yawRaw = Math.atan2(dir.x, dir.z) - refYaw;
      const yawWrapped = Math.atan2(Math.sin(yawRaw), Math.cos(yawRaw));
      const pitchRaw = Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) - refPitch;
      const yMax = yawLimit * norm[i];
      const pMax = pitchLimit * norm[i];
      const h = MathUtils.clamp(yawWrapped * norm[i] * k, -yMax, yMax);
      const v = MathUtils.clamp(pitchRaw * norm[i] * k, -pMax, pMax);
      if (Math.abs(yawWrapped * k) > yawLimit || Math.abs(pitchRaw * k) > pitchLimit) limited = true;
      joint.quaternion.multiply(delta.setFromEuler(euler.set(-v, h, 0, 'YXZ')));
      joint.updateWorldMatrix(false, true);
      lastYaw += h;
      lastPitch += v;
    });
    return { yaw: lastYaw, pitch: lastPitch, limited };
  };
}

// Ground-clamped two-bone foot IK helper with optional world-XZ locking during stance.
export function footLock(
  leg,
  { target, floorY = 0, soleOffset = 0, pole = new Vector3(0, 0, 1), planted = false },
) {
  if (!leg?.hip || !leg?.knee || !leg?.ankle || !target)
    throw Error('footLock requires { hip, knee, ankle } and target');
  const clamped = target.clone();
  clamped.y = Math.max(clamped.y, floorY + soleOffset);
  if (planted) {
    if (!leg._lockXZ) leg._lockXZ = [clamped.x, clamped.z];
    clamped.x = leg._lockXZ[0];
    clamped.z = leg._lockXZ[1];
  } else {
    leg._lockXZ = null;
  }
  const miss = twoBone(leg.hip, leg.knee, leg.ankle, clamped, pole);
  return { target: clamped, miss };
}
