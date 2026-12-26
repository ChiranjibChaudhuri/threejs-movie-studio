import * as T from 'three';
import { rowan } from '../shared/rowan.js';
import { faceTrack } from '../shared/performance.js';
import { environment } from '../shared/look.js';
import { pose, seeded, release, ease } from '../shared/motion.js';

// Out-of-focus window lights on a few depth planes. No portrait imagery is used in the scene.
function windowLights(scene, seed) {
  const random = seeded(seed);
  function spriteMap(stops) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const ctx = c.getContext('2d'),
      g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [x, alpha] of stops) g.addColorStop(x, 'rgba(255,255,255,' + alpha + ')');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    return new T.CanvasTexture(c);
  }
  const disc = spriteMap([
    [0, 0.7],
    [0.45, 0.81],
    [0.56, 0.72],
    [0.76, 0.13],
    [1, 0],
  ]);
  const glow = spriteMap([
    [0, 1],
    [0.35, 0.59],
    [0.7, 0.15],
    [1, 0],
  ]);
  function light(map, color, x, y, z, w, h, opacity) {
    const s = new T.Sprite(
      new T.SpriteMaterial({
        map,
        color,
        opacity,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
    s.scale.set(w, h, 1);
    s.position.set(x, y, z);
    scene.add(s);
  }
  scene.background = new T.Color(0x0d131c);
  light(glow, 0x192e38, 0.67, 1.83, -2.25, 2.8, 2.75, 0.55);
  light(glow, 0x5a3b2c, -0.52, 1.48, -2.15, 1.5, 1.6, 0.23);
  light(glow, 0x283440, -0.98, 2.05, -2.4, 1.4, 2.65, 0.34);
  for (const [x, y, z, count] of [
    [-0.78, 1.89, -2, 6],
    [-0.62, 1.57, -1.5, 9],
    [0.61, 1.77, -1.8, 8],
    [0.85, 1.45, -2.4, 6],
    [-1.1, 1.45, -3, 5],
    [1.1, 2.03, -3.1, 4],
  ]) {
    for (let i = 0; i < count; i++) {
      const a = x + 0.102 * ((i % 3) - 1) + random() * 0.04,
        b = y + 0.081 * Math.floor(i / 3) + random() * 0.03;
      const r = 0.061 + random() * 0.068,
        k = 0.023 + 0.175 * random() ** 3;
      const color = random() > 0.3 ? 0xff9136 : 0xffac54;
      light(disc, color, a, b, z, r, r, k);
      light(glow, color, a, b, z, r * 2.5, r * 2.5, k * 0.29);
    }
  }
}

async function setup({ renderer, width, height, seed }, trace) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(20, width / height, 0.035, 8);
  const actor = await rowan(renderer, seed);
  scene.add(actor.root);
  let disposeLight;
  if (trace) {
    // Keep the pose and camera. Replace screen sprites and the filtered studio reflection.
    scene.background = new T.Color(0x142634);
    actor.root.traverse((m) => {
      if (!m.isMesh || m.material.isMeshStandardMaterial) return;
      const { map, color, side } = m.material;
      m.material = new T.MeshStandardMaterial({ map, color, side, roughness: 0.84 });
    });
  } else {
    windowLights(scene, seed);
    disposeLight = await environment(renderer, scene, { intensity: 0.21 });
    const { RectAreaLightUniformsLib } = await import('three/addons/lights/RectAreaLightUniformsLib.js');
    RectAreaLightUniformsLib.init();
  }
  function softbox(color, power, w, h, x, y, z) {
    const panel = new T.RectAreaLight(color, power, w, h);
    panel.position.set(x, y, z);
    panel.lookAt(0, 1.81, 0.08);
    scene.add(panel);
  }
  softbox(0xffead9, trace ? 6.5 : 3.4, 0.64, 0.86, -0.51, 2.09, 0.79);
  softbox(0xd4e3f7, trace ? 4.2 : 1.59, 0.45, 0.63, 0.49, 1.94, 0.88);
  softbox(0xffbf88, 10.7, 0.36, 0.67, -0.44, 1.94, -0.16);
  softbox(0x7ec8f9, 9.2, 0.32, 0.61, 0.51, 2.02, -0.21);
  softbox(0xfff6e8, 47, 0.074, 0.057, -0.145, 1.879, 0.95);
  const key = new T.DirectionalLight(0xffe3cf, 0.94);
  key.position.set(-0.8, 2.3, 0.78);
  key.target.position.set(0, 1.81, 0.1);
  key.castShadow = true;
  Object.assign(key.shadow.camera, {
    left: -0.26,
    right: 0.26,
    bottom: -0.26,
    top: 0.26,
    near: 0.3,
    far: 2,
  });
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = 0.00052;
  key.shadow.bias = -0.00011;
  key.shadow.radius = 3;
  if (!trace) scene.add(key, key.target);
  const tracks = new Map();
  function direct({ shot, time }) {
    if (!tracks.has(shot)) tracks.set(shot, faceTrack(shot.performance));
    const p = tracks.get(shot)(time);
    const body = pose(shot.body, time);
    actor.act(p, body);
    const push = ease(time, 0.55, 4.84);
    camera.position.set(0.017 - 0.049 * push, 1.822, 0.99 - 0.054 * push);
    camera.lookAt(0.008 + 0.009 * push, 1.813, 0.08);
  }
  return { scene, camera, direct, disposeLight };
}

export async function buildTrace(options) {
  const { scene, camera, direct } = await setup(options, true);
  direct(options);
  return { scene, camera };
}

export async function build(options) {
  const { scene, camera, direct, disposeLight } = await setup(options, false);
  return {
    draw(timing) {
      direct(timing);
      options.renderer.render(scene, camera);
    },
    dispose() {
      disposeLight();
      release(scene);
    },
  };
}
