import { readFileSync } from 'node:fs';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { rowan } from '../src/shared/rowan.js';
import { portraitTrack } from '../src/shared/sculpt.js';
import { bodyTrack } from '../src/shared/direction.js';
import { skeletonCheck } from '../src/measure.js';

// The GLB uses embedded textures. For a geometry check, skip image decoding only.
async function load(seed, detail, face) {
  const bytes = readFileSync('media/rowan.glb');
  const loader = new GLTFLoader();
  loader.register(() => ({ name: 'SKIP_IMAGE_DECODE', loadTexture: async () => new T.Texture() }));
  const model = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  );
  const profile = face ? JSON.parse(readFileSync(face, 'utf8')) : null;
  const rig = await rowan({}, seed, model, undefined, detail, profile);
  return { ...rig, checkBones: skeletonCheck(T, rig.root) };
}
const actors = new Map();
export async function inspect({ shot, start }, film) {
  const detail = shot.human?.detail ?? 'standard';
  const face = shot.human?.faces?.[0];
  const key = JSON.stringify([film.seed, detail, face]);
  if (!actors.has(key)) actors.set(key, await load(film.seed, detail, face));
  const actor = actors.get(key);
  const sample = portraitTrack(shot.performance),
    body = bodyTrack(shot.body, shot.breathing, shot.human?.motion);
  actor.validateSpeech(sample.speechKeys);
  const result = {
    frames: shot.frames,
    limitedFrames: 0,
    maxGazeError: 0,
    peakHeadSpeed: 0,
    peakJaw: 0,
    maxBoneStretch: 0,
  };
  const events = [];
  const max = (field, n, f) => {
    if (!Number.isFinite(n)) throw Error('Invalid ' + field + ' on frame ' + f);
    if (n > result[field]) {
      result[field] = n;
      result[field + 'Frame'] = f;
    }
  };
  let previous, first, last;
  const direction = new T.Quaternion();
  for (let f = 0; f < shot.frames; f++) {
    const t = ((shot.offset ?? 0) + f) / film.fps;
    const p = sample(t);
    const { eyes, opening } = actor.act(p, body(t));
    const anatomy = actor.checkBones();
    result.segments = anatomy.segments;
    if (anatomy.maximum > result.maxBoneStretch) result.bone = anatomy.bone;
    max('maxBoneStretch', anatomy.maximum, f);
    actor.head.getWorldQuaternion(direction);
    if (!direction.toArray().every(Number.isFinite)) throw Error('Invalid head pose at ' + f);
    if (previous)
      max('peakHeadSpeed', T.MathUtils.radToDeg(direction.angleTo(previous)) * film.fps, f);
    previous = direction.clone();
    const state = { rotation: direction.toArray(), jaw: opening, gaze: p.gaze };
    if (!first) first = state;
    last = state;
    if (eyes.some((e) => e.limited)) result.limitedFrames++;
    max('maxGazeError', Math.max(...eyes.map((e) => e.errorDegrees)), f);
    max('peakJaw', opening, f);
  }
  function warn(field, limit, title, fix) {
    if (result[field] > limit)
      events.push({
        frame: start + result[field + 'Frame'],
        title,
        text: shot.id + ' · ' + result[field].toFixed(2),
        fix,
      });
  }
  warn(
    'maxGazeError',
    0.1,
    'Eye target beyond reach (degrees)',
    'Rekey the target or let the head lead further into the turn.',
  );
  warn(
    'peakHeadSpeed',
    300,
    'Fast head rotation (degrees per second)',
    'Inspect the turn and neighbouring frames.',
  );
  warn('peakJaw', 1.001, 'Jaw hinge overdrive', 'Reduce overlapping speech and jaw controls.');
  warn(
    'maxBoneStretch',
    0.02,
    'Bone length drift (fraction)',
    'Check skin and parent transforms around ' + result.bone,
  );
  return { result, events, first, last };
}
