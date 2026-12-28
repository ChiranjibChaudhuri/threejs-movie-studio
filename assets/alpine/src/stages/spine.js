import * as T from 'three';
import { trekker } from '../shared/trekker.js';
import { V, route } from '../shared/climb.js';
import { daylight, skyDome, sunLight, outdoorLight } from '../shared/daylight.js';
import { traceWind, traceSky } from '../shared/traced-world.js';
import { peaksAndSky, yaw, noise } from '../shared/alps.js';
import { meadow } from '../shared/meadow.js';
import { orchard } from '../shared/orchard.js';
import { cinema } from '../shared/cinema.js';
import { ease, mix, release } from '../shared/motion.js';

export function buildWorld({ width, height, seed, shot }) {
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(30.8, width / height, 0.045, 680);
  const day = daylight({ heading: yaw, ...shot.daylight }),
    time = { value: 0, wind: { value: day.wind }, sun: { value: new V(...day.sun) } };
  const actor = trekker(scene, shot?.human);
  scene.traverse((o) => {
    if (o.isMesh) o.userData.mobile = true;
  });
  const across = new V(Math.cos(yaw), 0, Math.sin(yaw)),
    forward = new V(Math.sin(yaw), 0, -Math.cos(yaw));
  const key = sunLight(day),
    dome = skyDome(day, noise);
  scene.add(key, key.target, dome);
  peaksAndSky(scene, time);
  const pad = meadow(scene, time, seed);
  const petals = orchard(scene, time, seed);
  function direct({ time: t }) {
    const u = (t * 24) / 191,
      pan = 0.55 * u + 0.45 * ease(u);
    const { pelvis, feet } = actor.pose(t);
    time.value = t;
    pad(feet);
    petals(t);
    const dist = mix(8.34, 10.7, pan),
      v = dist * 0.551;
    cam.position
      .set(pelvis.x, route(pelvis.x) + v * mix(0.377, 0.341, pan), 0)
      .addScaledVector(forward, -dist)
      .addScaledVector(across, v * 1.777 * mix(0.198, 0.142, pan));
    cam.rotation.set(-0.031, -yaw + 0.012 - 0.022 * pan, 0, 'YXZ');
    return { focus: dist };
  }
  return { scene, camera: cam, poseFrame: direct, day, dome, key };
}
export async function build({ renderer, ...options }) {
  const { scene, camera, poseFrame, day, dome, key } = buildWorld(options);
  const cleanup = await outdoorLight(renderer, scene, day, dome);
  const film = cinema(renderer, scene, camera, poseFrame);
  return {
    scene,
    camera,
    draw: film.draw,
    linear: film.linear,
    dispose() {
      film.dispose();
      cleanup();
      release(scene);
    },
  };
}
export function buildTrace(options) {
  const stage = buildWorld(options),
    { scene, day, dome } = stage;
  scene.remove(dome);
  release(dome);
  scene.background = scene.environment = traceSky(day, noise);
  options.renderer.toneMapping = T.AgXToneMapping;
  options.renderer.toneMappingExposure = day.exposure;
  const wind = traceWind(scene, day);
  const poseFrame = (args) => {
    stage.poseFrame(args);
    wind(args.time);
  };
  poseFrame(options);
  return { scene, camera: stage.camera, poseFrame };
}
