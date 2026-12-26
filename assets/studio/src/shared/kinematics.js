import { Vector3, Quaternion, MathUtils } from 'three';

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
