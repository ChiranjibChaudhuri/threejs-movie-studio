import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { cinema } from '../shared/cinema.js';
import { release, ease, seeded } from '../shared/motion.js';
import { setup } from './express.js';
import { sorter, railZ, storyTime } from '../shared/sorter.js';

const mat = (color, roughness = 0.56, metalness = 0, other = {}) =>
  new T.MeshStandardMaterial({ color, roughness, metalness, ...other });
function add(g, shape, surface, x = 0, y = 0, z = 0) {
  const obj = new T.Mesh(shape, surface);
  obj.position.set(x, y, z);
  obj.receiveShadow = obj.castShadow = true;
  g.add(obj);
  return obj;
}
function block(g, size, surface, p, r = 0) {
  return add(g, r ? new RoundedBoxGeometry(...size, 2, r) : new T.BoxGeometry(...size), surface, ...p);
}
function printFace(code, parcel = false) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d'),
    random = seeded(code + 44);
  ctx.fillStyle = parcel ? '#eddbad' : code % 2 ? '#123639' : '#973f25';
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = ctx.strokeStyle = parcel ? '#4a3023' : '#ffe0a4';
  ctx.lineWidth = 6;
  ctx.strokeRect(19, 19, 474, 474);
  ctx.textAlign = 'center';
  ctx.font = 'bold 41px Georgia';
  ctx.fillText(parcel ? 'VIA RAIL' : 'EXPRESS', 256, 94);
  ctx.font = 'bold 264px Georgia';
  ctx.fillText(String(code).padStart(2, '0'), 256, 354);
  ctx.fillRect(86, 414, 340, 5);
  ctx.fillRect(140, 432, 232, 3);
  for (let i = 0; i < 7000; i++) {
    ctx.fillStyle = random() < 0.5 ? '#26140622' : '#ffe4bd24';
    ctx.fillRect(random() * 512, random() * 512, random() * 4, 1 + random() * 3);
  }
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return mat(0xffffff, 0.61, 0.08, { map });
}

export function machine(scene, parts) {
  const brass = mat(0xe7ad58, 0.25, 0.78),
    iron = mat(0x214546, 0.34, 0.56),
    wood = mat(0x77391e, 0.47),
    ink = mat(0x132127, 0.44, 0.39);
  const wrap = mat(0xc28b57, 0.82),
    tape = mat(0x8e3727, 0.71),
    pale = mat(0xe2bc86, 0.69),
    bolts = new T.CylinderGeometry(0.009, 0.009, 0.005, 16);
  const bodies = new Map();
  for (const { name, kind, size, centre, q } of parts) {
    if (kind === 'invisible') continue;
    const group = new T.Group();
    group.position.fromArray(centre);
    group.quaternion.copy(q);
    scene.add(group);
    bodies.set(name, group);
    const [w, h, d] = size;
    if (kind === 'tag') {
      const code = Number(name.slice(3)) + 1;
      block(group, size, brass, [0, 0, 0], 0.009);
      block(group, [w + 0.001, h - 0.028, d + 0.001], iron, [0, 0, 0], 0.005);
      const enamel = printFace(code);
      for (const sign of [-1, 1]) {
        add(
          group,
          new T.PlaneGeometry(d * 0.91, h * 0.79),
          enamel,
          sign * (w / 2 + 0.001),
          0,
          0,
        ).rotation.y = (sign * Math.PI) / 2;
        for (const yy of [-0.106, 0.106])
          add(group, bolts, brass, 0, yy, sign * (d / 2 + 0.002)).rotation.x = Math.PI / 2;
      }
    } else if (kind === 'parcel') {
      const code = Number(name.slice(6)) + 10;
      block(group, size, code % 2 ? wrap : pale, [0, 0, 0], 0.006);
      block(group, [0.018, h + 0.002, d + 0.002], tape, [-0.023, 0, 0], 0.002);
      block(group, [w + 0.002, h + 0.002, 0.012], tape, [0, 0, 0.029], 0.002);
      block(group, [w + 0.002, 0.006, d + 0.002], wood, [0, -0.009, 0], 0.002);
      const label = printFace(code, true);
      add(group, new T.PlaneGeometry(0.057, 0.047), label, 0.033, 0.029, d * 0.5 + 0.0009).rotation.z =
        0.13;
      add(group, new T.PlaneGeometry(0.057, 0.047), label, w * 0.5 + 0.001, 0.029, -0.017).rotation.y =
        Math.PI / 2;
    } else if (kind === 'paddle') {
      block(group, size, mat(0xa3371e, 0.31, 0.49), [0, 0, 0], 0.013);
      for (const sign of [-1, 1]) {
        block(group, [w + 0.001, 0.012, d + 0.002], brass, [0, sign * 0.161, 0]);
        add(
          group,
          new T.CylinderGeometry(0.065, 0.068, 0.009, 32),
          brass,
          sign * 0.022,
          0.028,
          0,
        ).rotation.z = Math.PI / 2;
      }
    } else {
      block(group, size, kind === 'deck' ? iron : kind === 'wood' ? wood : brass, [0, 0, 0], 0.007);
      if (kind === 'deck') {
        for (const y of [-0.028, 0.025]) block(group, [w - 0.01, 0.005, d + 0.001], brass, [0, y, 0]);
        for (let x = -0.9; x <= 0.93; x += 0.113)
          add(group, bolts, brass, x, 0, d / 2 + 0.001).rotation.x = Math.PI / 2;
      }
    }
  }
  // Hinge centre, brackets, cast-iron stands and nickel feet.
  add(scene, new T.CylinderGeometry(0.023, 0.023, 0.52, 32), brass, 1.815, 0.558, railZ).rotation.x =
    Math.PI / 2;
  for (const s of [-1, 1]) {
    block(scene, [0.086, 0.085, 0.036], iron, [1.815, 0.535, railZ + s * 0.213], 0.012);
    add(
      scene,
      new T.CylinderGeometry(0.032, 0.032, 0.019, 24),
      ink,
      1.815,
      0.558,
      railZ + s * 0.252,
    ).rotation.x = Math.PI / 2;
  }
  for (const [x, h, w] of [
    [0.99, 0.817, 0.19],
    [1.52, 0.426, 0.51],
    [2.27, 0.426, 0.51],
    [3.22, 0.426, 0.51],
  ]) {
    for (const z of [railZ - w * 0.5, railZ + w * 0.5]) {
      block(scene, [0.049, h, 0.048], iron, [x, h * 0.5, z], 0.006);
      for (const y of [0.043, h - 0.038]) block(scene, [0.068, 0.029, 0.063], brass, [x, y, z], 0.004);
      block(scene, [0.105, 0.036, 0.106], ink, [x, 0.018, z], 0.005);
    }
    block(scene, [0.11, 0.044, w + 0.065], iron, [x, h - 0.019, railZ], 0.004);
  }
  return bodies;
}

// Soft contact occlusion under the sorter, boots and moving cargo for the
// real-time renderer. In traced shots the floor receives indirect light directly.
function contacts(scene, bodies, actor) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d'),
    fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [u, a] of [
    [0, 1],
    [0.36, 0.79],
    [0.7, 0.21],
    [1, 0],
  ])
    fade.addColorStop(u, 'rgba(24,11,6,' + a + ')');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 128, 128);
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  const shade = (x, z, w, d, opacity) => {
    const plane = new T.Mesh(
      new T.PlaneGeometry(w, d),
      new T.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false }),
    );
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(x, 0.001, z);
    scene.add(plane);
    return plane;
  };
  shade(2.29, railZ, 3.27, 1.23, 0.31);
  for (const [x, w] of [
    [0.99, 0.19],
    [1.52, 0.51],
    [2.27, 0.51],
    [3.22, 0.51],
  ])
    for (const sign of [-1, 1]) shade(x, railZ + (w * sign) / 2, 0.29, 0.28, 0.55);
  const moving = [];
  for (const name of ['AnkleL', 'AnkleR'])
    moving.push([actor.getObjectByName(name), shade(0, 0, 0.34, 0.46, 0), 0.09]);
  for (const [name, obj] of bodies)
    if (name.startsWith('parcel')) moving.push([obj, shade(0, 0, 0.41, 0.41, 0), 0.08]);
  const p = new T.Vector3();
  return () => {
    for (const [obj, plane, rest] of moving) {
      obj.getWorldPosition(p);
      plane.position.set(p.x, 0.001, p.z);
      plane.material.opacity = 0.59 * Math.exp(-10 * Math.max(0, p.y - rest));
      plane.scale.setScalar(1 + Math.max(0, p.y - rest));
    }
  };
}

async function load(options, trace) {
  const stage = await setup(options, trace);
  const { scene, camera, actor, face, tail, signal } = stage;
  const simulation = await sorter(actor);
  const bodies = machine(scene, simulation.parts);
  const occlude = trace ? null : contacts(scene, bodies, actor);
  const panel = new T.RectAreaLight(0xffdbad, 9, 2.55, 1.15);
  panel.position.set(2.64, 2.24, 0.64);
  panel.lookAt(2.52, 0.62, railZ);
  scene.add(panel);
  const cool = new T.RectAreaLight(0x99d4ff, 5.2, 1.78, 0.91);
  cool.position.set(3.67, 1.98, -1.16);
  cool.lookAt(3.14, 0.9, railZ);
  scene.add(cool);
  const V = T.Vector3;
  function direct({ time, shot, u }) {
    const t = storyTime(time),
      state = simulation.motion(t, bodies);
    occlude?.();
    face(state);
    tail(state);
    signal.position.copy(state.center);
    signal.quaternion.copy(state.spin);
    const focus = new V(),
      pan = ease(u);
    switch (shot.id) {
      case 'Intake':
        camera.position.set(0.63 - 0.49 * pan, 1.1, 3.96 - 0.19 * pan);
        focus.set(0.29, 0.808, 0.045);
        break;
      case 'Pass':
        camera.position.set(2.43 - 0.49 * pan, 1.19 + 0.18 * pan, 3.28 - 0.59 * pan);
        focus.set(0.14 + 0.29 * pan, 0.819 + 0.19 * pan, -0.02);
        break;
      case 'Transfer':
        camera.position.set(1.65 + 0.39 * u, 1.22 - 0.15 * u, 1.29 - 0.21 * u);
        focus.set(state.center.x + 0.122, state.center.y - 0.032, railZ);
        break;
      case 'Cascade':
        camera.position.set(3.84 + 0.6 * pan, 1.45 - 0.51 * pan, 2.28 - 0.31 * pan);
        focus.set(2.55 + 1.06 * pan, 0.577 - 0.266 * pan, railZ);
        break;
      case 'Receipt':
        camera.position.set(1.92 - 0.34 * pan, 1.49, 1.04 + 0.13 * pan);
        focus.copy(actor.getObjectByName('Head').localToWorld(new V(0, 0.071, 0.112)));
        break;
      default:
        throw Error('Unknown dispatch camera ' + shot.id);
    }
    camera.lookAt(focus);
    camera.focusDistance = camera.position.distanceTo(focus);
    return { focus: camera.focusDistance };
  }
  return { ...stage, direct };
}
export async function buildTrace(options) {
  const { scene, camera, direct } = await load(options, true);
  direct(options);
  return { scene, camera, poseFrame: direct };
}
export async function build(options) {
  const { scene, camera, direct, disposeLight } = await load(options, false);
  const exposure = cinema(options.renderer, scene, camera, direct);
  return {
    scene,
    camera,
    draw: exposure.draw,
    dispose() {
      exposure.dispose();
      disposeLight?.();
      release(scene);
    },
  };
}
