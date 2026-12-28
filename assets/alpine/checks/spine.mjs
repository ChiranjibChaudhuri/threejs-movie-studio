import * as T from 'three';
import { measure } from '../src/measure.js';
import { trekker } from '../src/shared/trekker.js';
import { route, trail, first, step, V } from '../src/shared/climb.js';

export async function inspect({ shot }, film) {
  const rig = trekker(new T.Scene(), shot.human);
  const locked = new Map();
  const test = (key, v, on) => {
    if (!on) {
      locked.delete(key);
      return 0;
    }
    if (!locked.has(key)) locked.set(key, v.clone());
    return locked.get(key).distanceTo(v);
  };
  let reach = 0,
    footSlide = 0,
    poleSlide = 0,
    tipGap = 0,
    soleGap = 0,
    deepest = 0;
  for (let i = 0; i < shot.frames * 3; i++) {
    const t = (i / 3 + (shot.offset ?? 0)) / film.fps;
    const { feet, hands, miss } = rig.pose(t);
    reach = Math.max(reach, miss);
    for (const [k, { foot }] of rig.legs.entries()) {
      for (const dx of [-0.083, 0.014, 0.169]) {
        const v = foot.localToWorld(new V(dx, -0.098, 0));
        const gap = v.y - route(v.x, v.z);
        deepest = Math.min(deepest, gap);
        if (feet[k].grounded) soleGap = Math.max(soleGap, Math.abs(gap));
        footSlide = Math.max(footSlide, test('boot' + k + ':' + dx, v, feet[k].grounded));
      }
      const p = rig.shafts[k].getWorldPosition(new V());
      if (hands[k].grounded) tipGap = Math.max(tipGap, Math.abs(p.y - trail(p.x, p.z)));
      poleSlide = Math.max(poleSlide, test('tip' + k, p, hands[k].grounded));
    }
  }
  rig.pose(0.5);
  const height = measure(T, rig.body).size[1];
  const result = {
    height,
    reach,
    footSlide,
    poleSlide,
    tipGap,
    soleGap,
    deepest,
    frames: shot.frames,
    strikeFrames: Array.from({ length: 12 }, (_, i) => Math.round((first + i * step) * film.fps)),
  };
  if (
    !(
      Math.max(footSlide, poleSlide, reach, tipGap) < 0.0005 &&
      soleGap < 0.009 &&
      deepest > -0.009 &&
      height > 1.5 &&
      height < 2.05
    )
  )
    throw Error('Trail contact ' + JSON.stringify(result));
  return { result, events: [] };
}
