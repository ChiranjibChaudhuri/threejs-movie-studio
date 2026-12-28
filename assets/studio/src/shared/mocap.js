import * as T from 'three';
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js';

// Parse once, seek by absolute source time. CMU and most MotionBuilder files
// use these names. Custom mappings are in canonical -> source order.
export function motionCapture(text, names = {}) {
  if (
    typeof text !== 'string' ||
    !text.trimStart().startsWith('HIERARCHY') ||
    !/^MOTION\s*$/m.test(text)
  )
    throw Error('Expected BVH hierarchy and motion');
  const count = Number(text.match(/Frames:\s*(\d+)/)?.[1]);
  const dt = Number(text.match(/Frame Time:\s*([.\de+-]+)/i)?.[1]);
  if (!Number.isInteger(count) || count < 2 || !(dt > 0 && Number.isFinite(dt)))
    throw Error('Invalid BVH duration');
  const { skeleton, clip } = new BVHLoader().parse(text);
  if (clip.tracks.some((t) => !t.values.every(Number.isFinite) || t.times.length !== count))
    throw Error('Malformed motion data');
  const root = skeleton.bones[0],
    mixer = new T.AnimationMixer(root),
    action = mixer.clipAction(clip);
  action.setLoop(T.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const joint = (name) => {
    const bone = skeleton.getBoneByName(names[name] ?? name);
    if (!bone) throw Error('BVH missing joint ' + name);
    return bone;
  };
  function sample(time, keys) {
    if (!Number.isFinite(time)) throw Error('Expected finite capture time');
    action.time = T.MathUtils.clamp(time, 0, clip.duration);
    mixer.update(0);
    root.updateMatrixWorld(true);
    return Object.fromEntries(
      keys.map((name) => [name, new T.Vector3().setFromMatrixPosition(joint(name).matrixWorld)]),
    );
  }
  return {
    clip,
    skeleton,
    sample,
    fps: 1 / dt,
    duration: clip.duration,
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    },
  };
}

export async function loadCapture(file, names) {
  const response = await fetch(file);
  if (!response.ok) throw Error('Unable to load BVH ' + file);
  return motionCapture(await response.text(), names);
}
