import { ramp, lerp } from './art.js';
import { perform } from './performance-ice.js';

// Retarget the capture to the actor's own proportions. Keep blocking and
// planted targets in the scene, with full-strength authored contact at impact.
export function boxingPerformance(capture, mode = 'natural') {
  if (!capture || mode === 'authored') return (f, dark) => perform(f, dark, mode);
  const names = ['Hips', 'LeftArm', 'RightArm', 'LeftHand', 'RightHand', 'RightForeArm'];
  const ref = capture.sample(0, names);
  const scale =
    0.672 /
    (ref.RightArm.distanceTo(ref.RightForeArm) + ref.RightForeArm.distanceTo(ref.RightHand));
  const window = (f, a, b, c, d) => ramp(a, b, f) * (1 - ramp(c, d, f));
  return (f, dark) => {
    const pose = perform(f, dark, mode);
    // Map the recorded cross to the near or far hand as the shot requires.
    const beats = dark
      ? [
          [0, 18, 34, 43, 4, 0.4, 0],
          [45, 51, 57, 65, 44, 0.5, 58],
          [84, 90, 94, 102, 143, 0.52, 95],
          [160, 168, 177, 186, 8, 0.34, 0],
          [269, 277, 284, 293, 7, 0.33, 0],
        ]
      : [
          [0, 14, 39, 54, 3, 0.32, 0],
          [65, 71, 77, 86, 44, 0.59, 78],
          [146, 156, 173, 192, 5, 0.39, 0],
          [236, 243, 250, 258, 9, 0.23, 0],
          [394, 407, 420, 432, 6, 0.14, 0],
        ];
    for (const [a, b, c, d, source, gain, impact] of beats) {
      const amount =
        gain * window(f, a, b, c, d) * (impact ? ramp(0.15, 3.6, Math.abs(f - impact)) : 1);
      if (!amount) continue;
      const t = impact ? source + (f - impact) * 0.88 : source + (f - a) * 0.52;
      const take = capture.sample(t / 24, names);
      const midpoint = take.LeftArm.clone().lerp(take.RightArm, 0.5);
      const width = take.LeftArm.clone().sub(take.RightArm);
      const trunk = midpoint.clone().sub(take.Hips);
      const mirror = impact === 78 || impact === 95;
      for (const [slot, hand, s] of [
        ['near', mirror ? take.LeftHand : take.RightHand, 1],
        ['far', mirror ? take.RightHand : take.LeftHand, -1],
      ]) {
        const delta = hand.clone().sub(midpoint);
        const target = [
          delta.z * scale,
          delta.y * scale + 0.206,
          s * Math.abs(delta.x) * scale * 0.8,
        ];
        const influence = amount * (impact && hand === take.RightHand ? 1 : 0.68);
        pose[slot] = pose[slot].map((v, j) => lerp(v, target[j], influence));
      }
      const w = pose.weight;
      pose.body[3] += Math.atan2(width.z, width.x) * amount * (mirror ? -0.55 : 0.55);
      w.lean += Math.atan2(trunk.z, trunk.y) * amount * 0.54;
      w.roll += Math.atan2(width.y, width.x) * amount;
      w.lateral += trunk.x * scale * amount * 0.47;
      w.hips -= amount * 0.14 * Math.atan2(width.z, width.x);
    }
    // Vale chambers his near fist above the shoulder before the opening jab.
    // The blend otherwise carries the wrist close to the IK pole at F48.
    // This offset and its velocity vanish at both ends, before the cut at F50.
    if (dark && f > 42 && f < 50) {
      const lift = Math.sin(((f - 42) * Math.PI) / 8) ** 2;
      pose.near[0] += 0.05 * lift;
      pose.near[1] += 0.1 * lift;
      pose.near[2] -= 0.05 * lift;
    }
    return pose;
  };
}
