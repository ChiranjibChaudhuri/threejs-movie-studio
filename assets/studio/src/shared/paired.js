import { Vector3 } from 'three';

// Synchronize on a marked contact in each original take. Different source
// rates and lead-ins are fine. Never loop or extrapolate at a take boundary.
export function pairedCapture(first, second, contact, joints = ['RightHand', 'RightHand']) {
  const clips = [first, second];
  if (
    !Array.isArray(contact) ||
    contact.length !== 2 ||
    contact.some((t, i) => !Number.isFinite(t) || t < 0 || t > clips[i].duration)
  )
    throw Error('Paired contact outside capture');
  const read = (dt) =>
    clips.map((clip, i) => {
      const joint = joints[i],
        p = clip.sample(contact[i] + dt, ['Hips', 'LeftArm', 'RightArm', joint]);
      return { root: p.Hips, shoulder: p.LeftArm.lerp(p.RightArm, 0.5), hand: p[joint] };
    });
  const ref = read(0);
  const axis = ref[1].root.clone().sub(ref[0].root).setY(0).normalize();
  if (axis.lengthSq() < 0.99) throw Error('Paired captures need shared world coordinates');
  const side = new Vector3(-axis.z, 0, axis.x);
  const scale =
    1.02 / (ref[0].root.distanceTo(ref[0].shoulder) + ref[1].root.distanceTo(ref[1].shoulder));
  if (!Number.isFinite(scale)) throw Error('Paired capture has no shoulder span');
  function delta(p, q) {
    const d = p.clone().sub(q);
    return new Vector3(axis.dot(d), d.y, side.dot(d)).multiplyScalar(scale);
  }
  const begin = -Math.min(...contact),
    end = Math.min(...clips.map((c, i) => c.duration - contact[i]));
  return {
    begin,
    end,
    sample(dt) {
      if (!Number.isFinite(dt) || dt < begin - 1e-6 || dt > end + 1e-6)
        throw Error('Time outside paired capture');
      return read(dt).map((p, i) => ({
        hand: delta(p.hand, ref[i].hand),
        shoulder: delta(p.shoulder, ref[i].shoulder),
        root: delta(p.root, ref[i].root),
      }));
    },
  };
}
