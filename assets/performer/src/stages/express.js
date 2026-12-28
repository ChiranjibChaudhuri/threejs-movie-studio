import * as T from 'three';
import { freeBell, applyBell, validateDynamics } from '../shared/dynamics.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { cinema } from '../shared/cinema.js';
import { environment } from '../shared/look.js';
import { ease, seeded, release } from '../shared/motion.js';
import { performanceRig, radius } from '../shared/fern.js';
import { expressions, brush } from '../shared/coat.js';

const mat = (color, roughness = 0.53, metalness = 0, more = {}) =>
  new T.MeshStandardMaterial({ color, roughness, metalness, ...more });
function put(parent, geo, material, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geo, material);
  m.position.set(x, y, z);
  m.receiveShadow = true;
  m.castShadow = true;
  parent.add(m);
  return m;
}
export function bell(scene) {
  const group = new T.Group();
  scene.add(group);
  const brass = mat(0xe69c44, 0.22, 0.76),
    black = mat(0x23191b, 0.49, 0.37),
    edge = mat(0xffcb78, 0.26, 0.84);
  put(group, new T.SphereGeometry(radius, 56, 32), brass);
  for (const y of [-0.012, 0, 0.012]) {
    const r = Math.sqrt(radius ** 2 - y * y);
    put(group, new T.TorusGeometry(r, 0.0027, 8, 64), y ? edge : black, 0, y).rotation.x = Math.PI / 2;
  }
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI * i) / 4,
      m = put(
        group,
        new T.SphereGeometry(0.0095, 16, 12),
        black,
        Math.sin(a) * 0.074,
        0.034,
        Math.cos(a) * 0.074,
      );
    m.scale.set(1, 1.45, 0.25);
    m.rotation.order = 'YXZ';
    m.rotation.set(-0.42, a, 0);
  }
  put(group, new T.TorusGeometry(0.015, 0.004, 10, 40), edge, 0, 0.092);
  return group;
}

function depot(scene, seed, extended) {
  const random = seeded(seed);
  const paint = mat(0x143540, 0.47, 0.39),
    frame = mat(0x163337, 0.31, 0.59),
    brass = mat(0xb97738, 0.34, 0.78);
  const shade = mat(0x35251f),
    ivory = mat(0xd5b992);
  const box = (p, w, h, d, m, x, y, z, bevel = 0) =>
    put(p, bevel ? new RoundedBoxGeometry(w, h, d, 2, bevel) : new T.BoxGeometry(w, h, d), m, x, y, z);
  const wood = document.createElement('canvas');
  wood.width = 1024;
  wood.height = 192;
  const ctx = wood.getContext('2d');
  ctx.fillStyle = '#b37c58';
  ctx.fillRect(0, 0, wood.width, wood.height);
  for (let i = 0; i < 9500; i++) {
    const y = random() * 192,
      x = random() * 1200 - 220;
    ctx.fillStyle = random() < 0.61 ? 'rgba(54,23,12,.11)' : 'rgba(255,229,166,.13)';
    ctx.fillRect(x, y, random() ** 3 * 254, random() * 0.95 + 0.1);
  }
  const map = new T.CanvasTexture(wood);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  if (extended) {
    map.wrapS = T.RepeatWrapping;
    map.repeat.x = 3;
  }
  for (let i = extended ? -22 : -9; i < 16; i++) {
    const woodMat = mat(new T.Color().setScalar(0.46 + 0.28 * random()), 0.42 + random() * 0.2, 0, {
      map,
    });
    box(scene, extended ? 24 : 8, 0.098, 0.246, woodMat, random() - 0.5, -0.049, i * 0.248, 0.004);
  }
  const train = new T.Group();
  scene.add(train);
  train.position.set(0, 0, -3.3);
  train.rotation.y = -0.27;
  box(train, 19, 3.7, 0.3, paint, 0, 1.35, 0);
  for (const [y, h, m] of [
    [0.14, 0.056, brass],
    [0.55, 0.021, brass],
    [0.665, 0.062, frame],
    [2.26, 0.056, brass],
    [2.42, 0.2, frame],
  ])
    box(train, 19, h, 0.075, m, 0, y, 0.176);
  // Frosted carriage glass with cloudy upper panes and light from above.
  const glass = document.createElement('canvas');
  glass.width = 256;
  glass.height = 384;
  const ctx2 = glass.getContext('2d'),
    light = ctx2.createLinearGradient(0, 0, 0, 384);
  for (const [p, color] of [
    [0, '#9a725c'],
    [0.14, '#fee6ce'],
    [0.26, '#d49770'],
    [0.87, '#573639'],
    [1, '#302737'],
  ])
    light.addColorStop(p, color);
  ctx2.fillStyle = light;
  ctx2.fillRect(0, 0, 256, 384);
  for (let i = 0; i < 3000; i++) {
    ctx2.fillStyle = random() < 0.5 ? '#ddddef14' : '#26170c15';
    ctx2.fillRect(random() * 256, random() * 384, random() * 1.1, random() ** 3 * 68);
  }
  const frosted = new T.CanvasTexture(glass);
  frosted.colorSpace = T.SRGBColorSpace;
  const lamp = mat(0xffca77, 0.37, 0.14, { emissive: 0xffb358, emissiveIntensity: 3.5 });
  for (let i = -6; i <= 6; i++) {
    const x = i * 1.34;
    const glow = mat(0x392022, 0.39, 0.53, {
      map: frosted,
      emissiveMap: frosted,
      emissive: 0xffb274,
      emissiveIntensity: 0.47 + random() * 0.61,
    });
    box(train, 1.17, 1.34, 0.096, brass, x, 1.45, 0.151, 0.046);
    box(train, 1.123, 1.28, 0.096, frame, x, 1.45, 0.162, 0.044);
    box(train, 1.027, 1.16, 0.084, glow, x, 1.45, 0.181, 0.04);
    box(train, 1.045, 0.034, 0.048, frame, x, 1.784, 0.225);
    box(train, 0.04, 1.21, 0.046, frame, x, 1.45, 0.225);
    box(train, 0.92, 0.055, 0.04, lamp, x, 1.922, 0.231, 0.014);
    box(train, 1.07, 0.17, 0.035, shade, x, 2.015, 0.245);
    for (const side of [-1, 1]) {
      for (let j = 0; j < 4; j++) {
        const m = put(
          train,
          new T.CylinderGeometry(0.027, 0.014, 1.15, 10),
          j % 2 ? shade : mat(0x824632),
          x + side * (0.38 + j * 0.033),
          1.43,
          0.242,
        );
        m.rotation.z = side * (0.103 - 0.028 * j);
      }
    }
  }
  if (extended) {
    box(scene, 0.16, 4.8, 10, paint, -4.8, 2, -0.4);
    for (const y of [0.1, 0.49, 0.56, 2.32, 2.41])
      box(scene, 0.05, 0.037, 10, brass, -4.711, y, -0.4, 0.004);
    for (let i = -4; i <= 3; i++) {
      const z = i * 1.21;
      box(scene, 0.09, 3.7, 0.14, frame, -4.672, 1.85, z, 0.012);
      box(scene, 0.115, 1.08, 0.25, brass, -4.621, 1.45, z, 0.015);
      box(scene, 0.12, 0.95, 0.19, lamp, -4.607, 1.45, z, 0.018);
      for (const y of [1.1, 1.8]) box(scene, 0.16, 0.044, 0.26, frame, -4.602, y, z, 0.009);
      box(scene, 0.138, 0.985, 0.019, frame, -4.599, 1.45, z);
      box(scene, 0.04, 1.35, 0.794, frame, -4.699, 1.446, z + 0.605, 0.02);
      box(scene, 0.046, 1.3, 0.744, paint, -4.693, 1.446, z + 0.605, 0.02);
    }
  }
  const post = mat(0x1e3e3b, 0.33, 0.68);
  for (const x of [-2.84, -1.4, 1.46, 2.92]) {
    box(scene, 0.137, 3.6, 0.147, post, x, 1.8, -1.355, 0.017);
    for (const y of [0.12, 0.263, 1.97, 2.06])
      box(scene, 0.186, 0.044, 0.207, brass, x, y, -1.355, 0.008);
    for (const sign of [-1, 1])
      box(scene, 0.074, 1.52, 0.061, post, x + sign * 0.512, 2.417, -1.35).rotation.z = -sign * 0.84;
  }
  // An inset enamel clock, raised brass index marks and separate hands.
  const clock = new T.Group();
  scene.add(clock);
  clock.position.set(extended ? -2.524 : -1.084, 1.63, -1.21);
  put(clock, new T.CylinderGeometry(0.244, 0.238, 0.084, 64), brass).rotation.x = Math.PI / 2;
  put(clock, new T.CircleGeometry(0.216, 64), ivory, 0, 0, 0.043);
  put(clock, new T.TorusGeometry(0.229, 0.011, 10, 72), brass, 0, 0, 0.045);
  for (let j = 0; j < 60; j++) {
    const a = (j * Math.PI) / 30,
      major = j % 5 === 0;
    box(
      clock,
      major ? 0.012 : 0.004,
      major ? 0.034 : 0.014,
      0.005,
      frame,
      0.187 * Math.sin(a),
      0.187 * Math.cos(a),
      0.047,
    ).rotation.z = -a;
  }
  for (const [a, l] of [
    [-0.98, 0.129],
    [0.77, 0.162],
  ])
    box(clock, 0.013, l, 0.01, frame, (l * Math.sin(a)) / 2, (l * Math.cos(a)) / 2, 0.056).rotation.z =
      -a;
  put(clock, new T.SphereGeometry(0.019, 16, 8), brass, 0, 0, 0.065);
  box(scene, 0.22, 0.054, 0.078, brass, extended ? -2.758 : -1.318, 1.63, -1.29);
}

export async function setup({ renderer, width, height, seed, shot, fps }, trace) {
  const Camera = trace
    ? (await import('/tracer/src/objects/PhysicalCamera.js')).PhysicalCamera
    : T.PerspectiveCamera;
  const scene = new T.Scene(),
    camera = new Camera(28, width / height, 0.04, 40);
  if (trace) {
    camera.bokehSize = 27;
    camera.apertureBlades = 8;
  }
  scene.background = new T.Color(0x385574);
  const extended = shot?.stage === 'dispatch';
  let disposeLight;
  if (!trace) {
    const { RectAreaLightUniformsLib } = await import('three/addons/lights/RectAreaLightUniformsLib.js');
    RectAreaLightUniformsLib.init();
    disposeLight = await environment(renderer, scene, { intensity: 0.23 });
    const key = new T.DirectionalLight(0xffddba, 0.8);
    key.position.set(-2.1, 3.4, 2.96);
    Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2.5, bottom: -1, near: 0.2, far: 9 });
    if (extended)
      Object.assign(key.shadow.camera, { left: -2.5, right: 5.5, top: 3.5, bottom: -2.75, far: 13 });
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.normalBias = 0.003;
    key.shadow.bias = -0.00021;
    key.castShadow = true;
    scene.add(key, key.target);
  }
  function panel(color, power, w, h, x, y, z) {
    const l = new T.RectAreaLight(color, power, w, h);
    l.position.set(x, y, z);
    l.lookAt(0, 1.09, 0);
    scene.add(l);
  }
  panel(0xffecd7, trace ? 9.75 : 6.4, 1.47, 1.65, -1.32, 2.26, 1.61);
  panel(0xbadfff, trace ? 3.6 : 2.29, 1.35, 1.63, 1.48, 1.92, 1.11);
  panel(0xff9652, 17.07, 1.18, 0.56, 0.74, 2.08, -0.88);
  depot(scene, seed, extended);
  const { scene: actor } = await new GLTFLoader().loadAsync('/media/Fern.glb');
  scene.add(actor);
  const signal = bell(scene),
    face = expressions(actor),
    tail = brush(actor),
    act = performanceRig(actor);
  const physics = validateDynamics(shot?.physics);
  const free =
    physics.mode === 'free'
      ? await freeBell(actor, act, physics, ((shot.offset ?? 0) + shot.frames) / fps)
      : null;
  function direct({ time }) {
    const state = act(time);
    if (free) applyBell(free, state, time);
    face(state);
    tail(state);
    signal.position.copy(state.center);
    signal.quaternion.copy(state.spin);
    const push = free ? 0 : ease(time, 0.49, 3.22);
    camera.position.set(0.52 - 0.94 * push, 1.04 + 0.372 * push, 3.93 - 2.285 * push);
    camera.lookAt(0.329 - 0.251 * push, 0.823 + 0.5 * push, 0.04);
    if (free) {
      camera.position.set(0.16, 1.36, 5.5);
      camera.lookAt(state.center.x * 0.45, 0.76, 0);
    }
    const eye = actor.getObjectByName('Head').localToWorld(new T.Vector3(0, 0.126, 0.147));
    camera.focusDistance = eye.sub(camera.position).dot(camera.getWorldDirection(new T.Vector3()));
    return { focus: camera.focusDistance };
  }
  return { scene, camera, direct, disposeLight, actor, face, tail, signal };
}
export async function buildTrace(options) {
  const { scene, camera, direct } = await setup(options, true);
  direct(options);
  return { scene, camera, poseFrame: direct };
}
export async function build(options) {
  const { renderer } = options;
  const { scene, camera, direct, disposeLight } = await setup(options, false);
  const exposure = cinema(renderer, scene, camera, direct);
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
