import { Scene } from 'three';
import { meshStats } from '../src/shared/human-detail.js';
import { sentinel } from '../src/shared/sentinel.js';
import { readFileSync } from 'node:fs';
import { motionCapture } from '../src/shared/mocap.js';
import { boxingPerformance } from '../src/shared/boxing.js';
import { sideStep } from '../src/shared/performance-ice.js';
import { ramp } from '../src/shared/art.js';

const cast = new Map();
const captures = new Map();
function actors(detail, costume) {
  const key = JSON.stringify([detail, costume]);
  if (!cast.has(key)) {
    const scene = new Scene();
    cast.set(
      key,
      [false, true].map((dark) => {
        const actor = sentinel(scene, dark, { detail, costume });
        return { ...actor, dark, ...meshStats(actor.root) };
      }),
    );
  }
  return cast.get(key);
}

// Inspect contacts after IK. Include the previous sample at a continuous cut,
// and the intervening half-frame to catch quick wrist turns around impacts.
export function inspect({ shot, start }, film) {
  const { motion = 'natural', detail = 'high' } = shot.human ?? {};
  const { costume, capture } = shot.human ?? {};
  if (capture && motion !== 'authored' && !captures.has(capture))
    captures.set(capture, motionCapture(readFileSync(capture, 'utf8')));
  const perform = boxingPerformance(captures.get(capture), motion);
  const result = {
      costume,
      capture: motion === 'authored' ? undefined : capture,
      motion,
      detail,
      triangles: [],
      plantSamples: 0,
      maxSlipMm: 0,
      maxSinkMm: 0,
      maxLockErrorMm: 0,
      maxTurnDeg: 0,
    },
    events = [];
  const mm = (m) => Math.round(m * 1e5) / 100;
  const first = shot.offset ?? 0,
    step = 24 / film.fps;
  for (const actor of actors(detail, costume)) {
    result.triangles.push(actor.triangles);
    let previous = null,
      rotations;
    const groups = actor.root.children.filter((o) => o.isGroup);
    for (let k = first ? -2 : 0; k < shot.frames * 2 - 1; k++) {
      const t = (first + k * 0.5) * step;
      if (actor.dark && t >= 357) break;
      const f = actor.dark ? Math.min(317, t) : t;
      const pose = actor.pose(
        perform(f, actor.dark, motion),
        f,
        actor.dark ? ramp(295, 312, f) : 0,
      );
      const z = actor.dark ? sideStep(f) : 0;
      for (const foot of pose.feet) foot.z += z;
      const angles = groups.map((o) => o.quaternion.clone());
      if (k >= 0) {
        if (rotations)
          for (const [i, q] of angles.entries())
            result.maxTurnDeg = Math.max(
              result.maxTurnDeg,
              Math.round((100 * q.angleTo(rotations[i]) * 180) / Math.PI) / 100,
            );
        pose.contacts.forEach((c, i) => {
          result.maxSinkMm = Math.max(result.maxSinkMm, mm(-c.clearance));
          if (!c.planted) return;
          result.plantSamples++;
          result.maxLockErrorMm = Math.max(result.maxLockErrorMm, mm(c.error));
          if (previous?.contacts[i].planted) {
            result.maxSlipMm = Math.max(
              result.maxSlipMm,
              mm(pose.feet[i].distanceTo(previous.feet[i])),
            );
          }
        });
      }
      previous = pose;
      rotations = angles;
    }
  }
  if (result.maxSlipMm > 1 || result.maxSinkMm > 1 || result.maxLockErrorMm > 1)
    events.push({
      frame: start,
      title: 'Check foot contact',
      text:
        shot.id +
        ' — ' +
        result.maxSlipMm +
        ' mm slip, ' +
        result.maxSinkMm +
        ' mm floor penetration',
      fix: 'Check support intervals, leg reach and root motion.',
    });
  if (result.maxTurnDeg > 60 && film.fps >= 24)
    events.push({
      frame: start,
      title: 'Fast limb turn',
      text: shot.id + ' — ' + result.maxTurnDeg + ' degrees in half a frame',
      fix: 'Check the elbow pole and the wrist path through the shoulder.',
    });
  return { result, events };
}
