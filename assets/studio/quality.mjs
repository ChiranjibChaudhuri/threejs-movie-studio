import { daylight } from './src/shared/daylight.js';
import { existsSync } from 'node:fs';
import { Quaternion, MathUtils } from 'three';
import { validateShot } from './src/shared/direction.js';
import { studySource } from './boards.mjs';

export async function preflight(film, selected, { study = false } = {}) {
  const events = [],
    shots = {};
  let previous;
  for (const cut of selected) {
    const { shot, start } = cut;
    validateShot(shot);
    try {
      if (shot.daylight !== undefined) daylight(shot.daylight);
      if (study && shot.study) studySource(shot);
      if (shot.lighting?.hdr && !existsSync(shot.lighting.hdr.slice(1)))
        throw Error('Missing ' + shot.lighting.hdr);
      if (!existsSync('checks/' + shot.stage + '.mjs')) {
        previous = null;
        continue;
      }
      const { inspect } = await import('./checks/' + shot.stage + '.mjs');
      const data = await inspect(cut, film);
      shots[shot.id] = data.result;
      events.push(...data.events);
      if (
        previous?.stage === shot.stage &&
        previous.end === (shot.offset ?? 0) &&
        previous.state &&
        data.first
      ) {
        const a = previous.state,
          b = data.first;
        const turn = MathUtils.radToDeg(
          new Quaternion().fromArray(a.rotation).angleTo(new Quaternion().fromArray(b.rotation)),
        );
        if (
          turn > 14 ||
          Math.abs(a.jaw - b.jaw) > 0.32 ||
          Math.hypot(...a.gaze.map((x, i) => x - b.gaze[i])) > 0.55
        )
          events.push({
            frame: start,
            title: 'Performance discontinuity across a continuous cut',
            text: shot.id,
            fix: 'Check offset, gaze, jaw and head pose on both sides.',
          });
      }
      previous = { stage: shot.stage, end: (shot.offset ?? 0) + shot.frames, state: data.last };
    } catch (error) {
      throw Error(shot.id + ' — ' + error.message, { cause: error });
    }
  }
  return { shots, events };
}
