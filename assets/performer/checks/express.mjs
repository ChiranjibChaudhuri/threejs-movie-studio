import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { freeBell, applyBell, validateDynamics } from '../src/shared/dynamics.js';
import { motionProbe } from '../src/shared/deformation.js';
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
  const probe = motionProbe(rig.getObjectByName('Performer'), {
    support: (p) => p.y < 0.018,
    grip: (p) => p.x > 0.47 && p.y < 0.866,
    fabric: (p) => Math.abs(p.x) > 0.15 && p.y > 0.7 && p.y < 1.23,
  });
  const physics = validateDynamics(shot.physics);
  const free =
    physics.mode === 'free'
      ? await freeBell(rig, act, physics, ((shot.offset ?? 0) + shot.frames) / film.fps)
      : null;
  const error = free ? 0 : act(catchTime).contact.distanceTo(ballistic(catchTime).center);
  let drift = 0,
    grip = 0,
    miss = 0;
  for (let i = 0; i < shot.frames; i++) {
    const t = (i + (shot.offset ?? 0)) / film.fps;
    const state = act(t);
    if (free) applyBell(free, state, t);
    probe.sample(i, t, state.center, radius, !free && t >= catchTime);
    drift = Math.max(drift, state.drift);
    if (!free && t >= catchTime) {
      grip = Math.max(grip, state.contact.distanceTo(state.center));
      miss = Math.max(miss, state.miss);
    }
    if (!(state.center.y >= radius - (free ? 0.015 : 1e-6)))
      throw Error('Signal bell crossed the floor');
  }
  const result = {
    mode: physics.mode,
    ...(free
      ? { contacts: free.events.filter((e) => e.a === 'bell' || e.b === 'bell') }
      : { floorImpacts: impacts, catchTime, contactError: error, gripError: grip, reachError: miss }),
    footDrift: drift,
    surface: probe.peak,
  };
  if (!((free || impacts.length === 1) && Math.max(drift, error, grip, miss) < 0.001))
    throw Error('Check the ballistic handoff and feet ' + JSON.stringify(result));
  const { speedDegSec, stretch, soleDrift, gripGap, penetration } = probe.peak;
  // Shot-specific limits. Record the frame and affected bone for inspection.
  if (
    !(
      speedDegSec < 270 &&
      stretch < 2.25 &&
      Math.max(soleDrift, gripGap, free ? 0 : penetration) < 0.001
    )
  )
    throw Error('Check sleeve binding, limb velocity or contact ' + JSON.stringify(probe.peak));
  return { result, events: [] };
}
