import { faceTrack } from './performance.js';
import { motionTrack } from './human-motion.js';
import { pose } from './motion.js';
import { gradeSettings } from './post.js';

const finite = Number.isFinite;
function bounded(v, lo, hi, name) {
  if (!finite(v) || v < lo || v > hi) throw Error(name + ' must be between ' + lo + ' and ' + hi);
}

export function lensSettings({
  samples = 1,
  shutter = 0,
  aperture = 0,
  focus = 1,
  skinRadius = 0,
} = {}) {
  bounded(samples, 1, 64, 'lens.samples');
  bounded(shutter, 0, 360, 'lens.shutter');
  bounded(aperture, 0, 100, 'lens.aperture');
  bounded(focus, 0.00001, 1e6, 'lens.focus');
  bounded(skinRadius, 0, 0.012, 'lens.skinRadius');
  if (!Number.isInteger(samples) || (samples === 1 && (shutter || aperture)))
    throw Error('Use integer lens.samples and at least two for blur');
  return { samples, shutter, aperture, focus, skinRadius };
}

export function bodyTrack(keys, breathing = {}, motion = 'authored') {
  if (!Array.isArray(keys) || !keys.length) throw Error('Missing body keys');
  keys.forEach((row, i) => {
    if (!Array.isArray(row) || row.length !== 5 || !row.every(finite) || (i && row[0] <= keys[i - 1][0]))
      throw Error(
        'body[' + i + '] needs increasing time, pitch, yaw, roll and chest pitch (five finite numbers)',
      );
  });
  const { amplitude = 0, period = 4, phase = 0 } = breathing;
  bounded(amplitude, 0, 0.1, 'breathing.amplitude');
  bounded(period, 0.25, 60, 'breathing.period');
  if (!finite(phase)) throw Error('Invalid breathing.phase');
  const sample = motion === 'natural' && keys.length > 1 ? motionTrack(keys) : (t) => pose(keys, t);
  return (t) => {
    const state = sample(t);
    const a = (t * 2 * Math.PI) / period + phase;
    state[3] += amplitude * (Math.sin(a) + 0.16 * Math.sin(2 * a - 0.8));
    return state;
  };
}

export function validateShot(shot) {
  try {
    lensSettings(shot.lens);
    if (shot.grade !== undefined) gradeSettings(shot.grade);
    if (shot.fadeIn !== undefined) {
      if (!Number.isSafeInteger(shot.fadeIn) || shot.fadeIn < 0)
        throw Error('fadeIn must be a non-negative integer frame count');
    }
    if (shot.fadeOut !== undefined) {
      if (!Number.isSafeInteger(shot.fadeOut) || shot.fadeOut < 0)
        throw Error('fadeOut must be a non-negative integer frame count');
    }
    if ((shot.fadeIn ?? 0) + (shot.fadeOut ?? 0) > shot.frames)
      throw Error('fadeIn + fadeOut exceeds shot frames');
    if (shot.transition !== undefined) {
      const tr = shot.transition;
      if (
        !tr ||
        typeof tr !== 'object' ||
        !['dissolve', 'fadeblack'].includes(tr.type) ||
        !Number.isSafeInteger(tr.frames) ||
        tr.frames < 1
      )
        throw Error('transition requires { type: "dissolve"|"fadeblack", frames: >=1 }');
    }
    if (shot.performance !== undefined || shot.stage === 'portrait') faceTrack(shot.performance);
    if (shot.stage === 'portrait') {
      bodyTrack(shot.body, shot.breathing, shot.human?.motion);
      const {
        key = 1,
        fill = 1,
        rim = 1,
        environment = 0.21,
        yaw = 0,
        hdr,
        matched = false,
      } = shot.lighting ?? {};
      for (const [name, v] of Object.entries({ key, fill, rim, environment }))
        bounded(v, 0, 50, 'lighting.' + name);
      if (!finite(yaw) || typeof matched !== 'boolean')
        throw Error('Invalid lighting yaw or matched flag');
      if (
        hdr !== undefined &&
        (typeof hdr !== 'string' || !/^[/]media[/][a-z0-9_ .-]+[.]hdr$/i.test(hdr))
      )
        throw Error('Use /media/name.hdr for a local HDR environment');
      if (matched && hdr) throw Error('Use the matched softboxes alone or disable matched for HDR');
    }
    if (shot.stage === 'meadow' && !['arrival', 'whisper', 'reveal'].includes(shot.camera))
      throw Error('Unknown camera ' + shot.camera);
  } catch (err) {
    throw Error(shot.id + ' — ' + err.message, { cause: err });
  }
}

// Different instants on a centered shutter, paired aperture samples with zero mean.
export function exposureSamples({ shot, frame, fps }, settings = lensSettings(shot.lens)) {
  const { samples, shutter, aperture, focus } = settings;
  return Array.from({ length: samples }, (_, i) => {
    const t = (i + 0.5) / samples - 0.5;
    const f = Math.min(shot.frames - 1, Math.max(0, frame + (t * shutter) / 360));
    const pair = Math.floor(i / 2);
    const angle = pair * 2.39996323 + Math.PI * (i % 2);
    const radius =
      samples % 2 && i === samples - 1
        ? 0
        : aperture * Math.sqrt((pair + 0.5) / Math.floor(samples / 2));
    return {
      shot,
      frame: f,
      fps,
      t: f / fps,
      time: ((shot.offset ?? 0) + f) / fps,
      u: f / Math.max(1, shot.frames - 1),
      dx: radius * Math.cos(angle),
      dy: radius * Math.sin(angle),
      focus,
    };
  });
}
