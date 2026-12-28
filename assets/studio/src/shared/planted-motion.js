import { Vector3, Quaternion, MathUtils } from 'three';
import { positionOf, orient } from './kinematics.js';
import { solveLimb } from './human-motion.js';

// Wrap an absolute pose function (including root motion) once per actor.
// Each interval captures its ankle at touchdown in world coordinates. Solve
// relative to the animated bone directions, retaining twist on imported rigs.
export function plantedMotion(basePose, legs) {
  if (typeof basePose !== 'function' || !Array.isArray(legs) || !legs.length)
    throw Error('Expected pose function and legs');
  const rotation = (o) => o.getWorldQuaternion(new Quaternion());
  const limbs = legs.map(({ hip, knee, ankle, contacts, pole = new Vector3(0, 0, 1) }) => {
    if (
      !hip?.parent ||
      knee?.parent !== hip ||
      ankle?.parent !== knee ||
      !Array.isArray(contacts) ||
      !pole?.isVector3 ||
      !(pole.lengthSq() > 0)
    )
      throw Error('Expected a contiguous hip/knee/ankle chain and contact list');
    let previous = -Infinity;
    const locks = contacts.map(({ start, end, blend = 0, anchor, rotation: quaternion }) => {
      if (
        ![start, end, blend].every(Number.isFinite) ||
        blend < 0 ||
        start - blend < previous ||
        start >= end
      )
        throw Error('Use increasing non-overlapping contact windows');
      previous = end + blend;
      if (
        (anchor !== undefined && !anchor?.isVector3) ||
        (quaternion !== undefined && !quaternion?.isQuaternion)
      )
        throw Error('Expected world ankle vector and quaternion');
      basePose(start);
      return {
        start,
        end,
        blend,
        at: anchor?.clone() ?? positionOf(ankle),
        turn: quaternion?.clone() ?? rotation(ankle),
      };
    });
    return { hip, knee, ankle, pole, locks };
  });
  // Mixer bindings may skip unchanged channels. Restore the untouched pose
  // before the next mixer evaluation, even on repeated or backward seeks.
  const nodes = limbs.flatMap((l) => [l.hip, l.knee, l.ankle]);
  let originals;
  function restore() {
    if (originals) nodes.forEach((o, i) => o.quaternion.copy(originals[i]));
    originals = undefined;
  }
  function pose(t) {
    if (!Number.isFinite(t)) throw Error('Expected finite time');
    restore();
    basePose(t);
    originals = nodes.map((o) => o.quaternion.clone());
    return limbs.map(({ hip, knee, ankle, pole, locks }) => {
      const lock = locks.find((w) => t >= w.start - w.blend && t <= w.end + w.blend);
      if (!lock) return { weight: 0, miss: 0 };
      const { start, end, blend, at, turn } = lock;
      const weight =
        blend === 0
          ? 1
          : MathUtils.smoothstep(t, start - blend, start) *
            (1 - MathUtils.smoothstep(t, end, end + blend));
      if (!weight) return { weight, miss: 0 };
      const a = positionOf(hip),
        b = positionOf(knee),
        c = positionOf(ankle);
      const target = c.clone().lerp(at, weight);
      const { joint, end: tip } = solveLimb(a, target, pole, a.distanceTo(b), b.distanceTo(c));
      const qa = rotation(hip),
        qb = rotation(knee),
        qc = rotation(ankle);
      const swing = (from, to, q) =>
        new Quaternion().setFromUnitVectors(from.normalize(), to.normalize()).multiply(q);
      const r1 = swing(b.clone().sub(a), joint.clone().sub(a), qa);
      const r2 = swing(c.clone().sub(b), tip.clone().sub(joint), qb);
      orient(hip, qa.slerp(r1, weight));
      orient(knee, qb.slerp(r2, weight));
      orient(ankle, qc.slerp(turn, weight));
      return { weight, miss: positionOf(ankle).distanceTo(target) };
    });
  }
  return { pose, restore };
}
