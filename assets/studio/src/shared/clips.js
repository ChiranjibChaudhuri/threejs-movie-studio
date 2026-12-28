import * as T from 'three';

// Seek-deterministic GLB clip sequencer and crossfader.
// Every pose(time) evaluates exact local clip times and effective weights with zero drift.
export function clipSequencer(actor, animations, schedule) {
  if (!actor || !Array.isArray(animations) || !Array.isArray(schedule) || !schedule.length)
    throw Error('clipSequencer requires actor, animations array and non-empty schedule');
  const mixer = new T.AnimationMixer(actor);
  const entries = schedule.map((item, i) => {
    const {
      name,
      start = 0,
      end,
      speed = 1,
      weight = 1,
      fadeIn = 0,
      fadeOut = 0,
      offset = 0,
      loop = 'repeat',
    } = item ?? {};
    const clip = T.AnimationClip.findByName(animations, name);
    if (!clip) throw Error('Missing animation clip: ' + name);
    if (
      !Number.isFinite(start) ||
      (end !== undefined && (!Number.isFinite(end) || end <= start)) ||
      !Number.isFinite(speed) ||
      speed <= 0 ||
      !Number.isFinite(weight) ||
      weight < 0 ||
      !Number.isFinite(fadeIn) ||
      fadeIn < 0 ||
      !Number.isFinite(fadeOut) ||
      fadeOut < 0 ||
      !Number.isFinite(offset) ||
      !['repeat', 'once', 'pingpong'].includes(loop)
    )
      throw Error('Invalid clip schedule entry at index ' + i + ' (' + name + ')');
    // Three caches actions by clip and root. Reusing the same action would let
    // a later occurrence overwrite an earlier one's time and weight.
    const action = mixer.clipAction(clip.clone());
    action.enabled = true;
    action.setLoop(T.LoopRepeat, Infinity);
    action.play();
    return { action, clip, start, end, speed, weight, fadeIn, fadeOut, offset, loop };
  });

  return {
    mixer,
    pose(time) {
      if (!Number.isFinite(time)) throw Error('clipSequencer.pose expects finite time');
      for (const e of entries) {
        const stop = e.end ?? e.start + e.clip.duration / e.speed;
        if (time < e.start || time > stop) {
          e.action.setEffectiveWeight(0);
          continue;
        }
        let w = e.weight;
        if (e.fadeIn > 0 && time < e.start + e.fadeIn) w *= (time - e.start) / e.fadeIn;
        if (e.fadeOut > 0 && time > stop - e.fadeOut) w *= (stop - time) / e.fadeOut;
        const raw = Math.max(0, (time - e.start) * e.speed + e.offset);
        const dur = Math.max(1e-6, e.clip.duration);
        let local;
        if (e.loop === 'once') local = Math.min(dur, raw);
        else if (e.loop === 'pingpong') {
          const cycle = raw % (2 * dur);
          local = cycle <= dur ? cycle : 2 * dur - cycle;
        } else local = raw % dur;
        e.action.time = local;
        e.action.setEffectiveWeight(Math.max(0, w));
      }
      mixer.update(0);
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(actor);
    },
  };
}
