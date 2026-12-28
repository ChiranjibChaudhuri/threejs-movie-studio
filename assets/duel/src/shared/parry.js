import { pairedCapture } from './paired.js';
import { sideStep } from './performance-ice.js';
import { V, ramp } from './art.js';

// Retarget a recorded meeting of two hands to the near wrists in this scene.
// Preserve the authored blocking and grounded legs. Both wrists converge on
// opposite sides of ONE world-space point, before the two-bone reach solve.
export function parry(solo, clips, settings) {
  if (!clips) return solo;
  const pair = pairedCapture(...clips, settings.contact);
  const contact = settings.frame ?? 58,
    center = V(...(settings.point ?? [-0.655, 1.5, 0.058]));
  const normal = V(...(settings.normal ?? [0.72, -0.36, -0.59])).normalize();
  const span = Math.min(8, 24 * Math.min(-pair.begin, pair.end));
  if (span < 3) throw Error('Need three frames on both sides of the paired contact');
  return (f, dark) => {
    const data = solo(f, dark);
    const d = f - contact;
    if (Math.abs(d) >= span) return data;
    const target = pair.sample(d / 24)[+dark],
      sign = dark ? -1 : 1;
    const mix = 1 - ramp(0.15, span, Math.abs(d));
    const hand = center
      .clone()
      .addScaledVector(normal, -sign * (settings.spacing ?? 0.116) * 0.5)
      .addScaledVector(target.hand, 0.56);
    hand.x *= sign;
    if (dark) hand.z -= sideStep(f);
    data.wrist = { hand, mix };
    if (data.weight) {
      const spine = target.shoulder.sub(target.root);
      data.weight.lean += mix * sign * spine.x * 0.7;
      data.weight.roll += mix * spine.z * 0.55;
      data.weight.lateral += mix * target.root.z * 0.24;
    }
    return data;
  };
}
