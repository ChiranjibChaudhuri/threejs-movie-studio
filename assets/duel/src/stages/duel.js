import {
  T,
  V,
  TAU,
  add,
  group,
  mesh,
  flat,
  metal,
  orb,
  box,
  rod,
  wire,
  loop,
  shell,
  lamina,
  fuse,
  scuff,
  spot,
  rng,
  clamp,
  lerp,
  ramp,
  keys,
} from '../shared/art.js';
import { sentinel } from '../shared/sentinel.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadCapture } from '../shared/mocap.js';
import { boxingPerformance } from '../shared/boxing.js';
import { sideStep } from '../shared/performance-ice.js';
import { court } from '../shared/court.js';
import { release } from '../shared/motion.js';
import { effects } from '../shared/ice.js';
import { parry } from '../shared/parry.js';
import { loadFace } from '../shared/scan.js';
import { cinema } from '../shared/cinema.js';
import { grade } from '../shared/finish.js';
export async function build({ renderer, width, height, shot }) {
  const human = shot?.human ?? {};
  const pair = human.motion !== 'authored' && human.pair;
  const [model, capture, clips, profiles] = await Promise.all([
    human.costume === 'martial' ? new GLTFLoader().loadAsync('/media/rowan.glb') : null,
    human.capture && human.motion !== 'authored' ? loadCapture('/' + human.capture) : null,
    pair ? Promise.all(pair.takes.map((path) => loadCapture('/' + path))) : null,
    human.faces && human.costume === 'martial' ? Promise.all(human.faces.map(loadFace)) : [],
  ]);
  const perform = parry(boxingPerformance(capture, human.motion), clips, pair);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(34, width / height, 0.035, 142);
  const set = court(scene, renderer);
  const dawn = sentinel(scene, false, { ...human, profile: profiles[0] }, model?.scene),
    night = sentinel(scene, true, { ...human, profile: profiles[1] }, model?.scene);
  dawn.bakeMotion(perform, sideStep);
  night.bakeMotion(perform, sideStep);
  const fx = effects(scene, night, human.motion, human.costume === 'martial');
  const finish = grade(renderer, scene, camera, width, height);
  function block(f) {
    const R = f >= 357;
    const a = dawn.pose(perform(f, false, human.motion), f);
    let k = Math.min(317, f);
    const b = night.pose(perform(k, true, human.motion), k, ramp(295, 312, f));
    const side = sideStep(f);
    night.root.position.z = side;
    for (let p of [b.head, b.hip, b.center, b.heart, ...b.hands, ...b.feet]) p.z += side;
    if (!R) dawn.look?.(b.head, f);
    if (k < 317) night.look?.(a.head, k);
    night.root.visible = !R;
    return { a, b };
  }
  function direct({ shot, time }) {
    const f = time * 24;
    let { a, b } = block(f);
    set.update(f);
    const C = V(),
      look = V();
    let lens = 34,
      tilt = 0;
    if (f < 25) {
      let u = f / 25;
      C.set(-0.08 - 0.19 * u, 1.654 + 0.062 * u, 1.51 - 0.26 * u);
      look.copy(a.head).add(V(0.14, -0.055, 0.018));
      lens = 27 - 2 * u;
    } else if (f < 50) {
      let u = (f - 25) / 25;
      C.set(1.25 - u * 1.06, 1.09 - u * 0.29, 5.34 - u * 0.76);
      look.set(0.024 - 0.25 * u, 1.127 - 0.07 * u, 0);
      lens = 33;
      tilt = -0.017;
    } else if (f < 91) {
      let u = (f - 50) / 41;
      C.set(-1.48 + u * 1.64, 1.636 - u * 0.58, 3.03 + 0.26 * u);
      look.set(-0.54, 1.175, 0.017);
      lens = 31;
      tilt = 0.04 * Math.sin(u * 5);
    } else if (f < 113) {
      let u = (f - 91) / 22;
      C.set(0.712 - u * 0.61, 1.322 + 0.39 * u, 2.16 + 0.05 * u);
      look.set(-0.659 - 0.21 * u, 1.324, 0.043);
      lens = 32;
      tilt = -0.06;
    } else if (f < 158) {
      let u = (f - 113) / 45,
        w = ramp(123, 149, f);
      C.set(-1.13 + 1.61 * u, 0.542 + 0.32 * u, 3.83 + 1.11 * w);
      look.set(-0.553 + 1.05 * w, 1.02 + 0.125 * Math.sin(u * 3.75), 0.024);
      lens = 37;
      tilt = 0.046 - 0.063 * w;
    } else if (f < 187) {
      const u = (f - 158) / 29;
      C.set(0.25 + 0.57 * u, 1.208 - 0.346 * u, 1.81 - 0.46 * u);
      look.copy(b.head).add(V(-0.057, -0.16, 0.031));
      lens = 34;
      tilt = 0.066;
    } else if (f < 217) {
      let u = (f - 187) / 30;
      C.set(1.1 - u * 2.223, 0.718 + u * 0.69, 4.57 - 0.81 * u);
      look.set(0.29 - 1.022 * u, 1.146, 0.029);
      lens = 40;
      tilt = -0.052;
    } else if (f < 251) {
      const u = (f - 217) / 34,
        w = ramp(226, 249, f);
      C.set(-1.4 + u * 1.454, 0.61 + 0.42 * u, 2.75 + 1.64 * w);
      look.set(-0.53 + 0.81 * w, 1.023 + 0.457 * Math.sin(u * 3.13), 0.05);
      lens = 36;
    } else if (f < 284) {
      let u = (f - 251) / 33;
      C.set(0.651 - 0.39 * u, 1.35 - 0.108 * u, 1.23 - 0.4 * u);
      look.copy(a.head).add(V(0.139, -0.161, 0.026));
      lens = 38;
      tilt = -0.076;
    } else if (f < 310) {
      let u = (f - 284) / 26;
      C.set(-1.94 + 1.075 * u, 1.044 + 0.414 * u, 4.51 - 0.51 * u);
      look.set(0.21 + 0.32 * u, 1.155, 0.022);
      lens = 32;
      tilt = -0.028;
    } else if (f < 333) {
      let u = (f - 310) / 23;
      C.set(-0.31 + 0.63 * u, 1.784 + 0.022 * u, 1.611 + 0.19 * u);
      look.copy(b.head).add(V(-0.065, -0.18, 0));
      lens = 33;
    } else if (f < 352) {
      let u = (f - 333) / 19;
      C.set(0.502 - u, 0.718 + 0.14 * u, 4.223 - 0.86 * u);
      look.set(0.198 + 0.311 * u, 1.02, 0.004);
      lens = 32;
    } else if (f < 384) {
      let u = (f - 352) / 32;
      C.set(1.961 - 1.97 * u, 1.404 - 0.751 * u, 2.605 + 1.15 * u);
      look.set(1.063 + 0.226 * u, 1.29 - 0.272 * u, 0.016);
      lens = 33;
      tilt = -0.068 + u * 0.111;
    } else if (f < 403) {
      let u = (f - 384) / 19;
      C.set(1.33 + 0.343 * u, 0.215 + 0.127 * u, 2.183 - 0.489 * u);
      look.set(1.405 + 0.143 * u, 0.323 - 0.122 * u, 0.181);
      lens = 27;
    } else {
      let u = (f - 403) / 29;
      C.set(2.316 - 0.392 * u, 0.777 + 0.304 * u, 2.688 - 0.563 * u);
      look.set(0.483 - 0.076 * u, 1.301 + 0.133 * u, 0);
      lens = 32 - u * 3;
    }
    let shake = 0;
    // Let the audience see contact before the recoil reaches the lens.
    for (let [i, p] of [
      [58, 0.055],
      [78, 0.065],
      [95, 0.083],
      [125, 0.117],
      [148, 0.048],
      [215, 0.04],
      [229, 0.087],
      [249, 0.06],
      [295, 0.056],
      [356, 0.115],
    ])
      if (f > i && f < i + 10)
        shake +=
          p * 0.5 * ramp(i, i + 1, f) * Math.exp((i + 1 - f) * 0.45) * (1 - ramp(i + 6, i + 10, f));
    // Equivalent at whole frames, but keep the camera below Nyquist during
    // subframe evaluation to avoid repeated oscillations within one shutter.
    look.x += shake * Math.sin((7.27 - TAU) * f);
    look.y += shake * Math.cos(2.524 * f) + 0.006 * Math.cos(f * 0.132);
    camera.position.copy(C);
    camera.fov = lens;
    camera.lookAt(look);
    camera.rotateZ(tilt + shake * Math.cos((5.1 - TAU) * f) * 0.45);
    camera.updateProjectionMatrix();
    let flash = fx.update(f, a, b, camera);
    // Track the aim point or honor an explicit focus distance in metres.
    return { flash, focus: shot.lens?.focus ?? camera.position.distanceTo(look) };
  }
  const lensPass = cinema(renderer, scene, camera, direct, (texture, timing, flash, out) =>
    finish.present(texture, timing.time * 24, flash, out),
  );
  function draw(timing) {
    if (timing.shot.lens || timing.shot.grade || timing.shot.fadeIn || timing.shot.fadeOut)
      return lensPass.draw(timing);
    finish.draw(timing.time * 24, direct(timing).flash);
  }
  return {
    linear: lensPass.linear,
    scene,
    camera,
    draw,
    block,
    dispose() {
      capture?.dispose();
      clips?.forEach((c) => c.dispose());
      lensPass.dispose();
      finish.dispose();
      set.dispose();
      release(scene);
    },
  };
}
