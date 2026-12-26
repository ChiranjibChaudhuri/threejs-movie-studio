import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Texture } from 'three';
import { performanceRig, ballistic, catchTime, radius, impacts } from '../src/shared/fern.js';

export async function readRig() {
  const loader = new GLTFLoader().register(() => ({
    name: 'NO_IMAGE_DECODING',
    loadTexture: async () => new Texture(),
  }));
  const { scene } = await loader.parseAsync(Uint8Array.from(readFileSync('media/Fern.glb')).buffer, '');
  return scene;
}
export async function inspect({ shot }, film) {
  const rig = await readRig(),
    act = performanceRig(rig);
  const error = act(catchTime).contact.distanceTo(ballistic(catchTime).center);
  let drift = 0,
    grip = 0,
    miss = 0;
  for (let i = 0; i < shot.frames; i++) {
    const t = (i + (shot.offset ?? 0)) / film.fps;
    const state = act(t);
    drift = Math.max(drift, state.drift);
    if (t >= catchTime) {
      grip = Math.max(grip, state.contact.distanceTo(state.center));
      miss = Math.max(miss, state.miss);
    }
    if (!(state.center.y >= radius - 1e-6)) throw Error('Signal bell crossed the floor');
  }
  const result = {
    floorImpacts: impacts,
    catchTime,
    contactError: error,
    footDrift: drift,
    gripError: grip,
    reachError: miss,
  };
  if (!(impacts.length === 1 && Math.max(drift, error, grip, miss) < 0.001))
    throw Error('Check the ballistic handoff and feet ' + JSON.stringify(result));
  return { result, events: [] };
}
