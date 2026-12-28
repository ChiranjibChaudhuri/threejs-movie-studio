import * as T from 'three';
import { seeded } from './motion.js';

const PRESETS = {
  rain: {
    life: 1.2,
    area: [8, 4, 8],
    velocity: [0, -9, 0],
    spread: [0.2, 0.5, 0.2],
    gravity: 2,
    size: 0.015,
    sizeEnd: 0.015,
    color: 0xc8e0ff,
  },
  snow: {
    life: 5,
    area: [8, 4, 8],
    velocity: [0.15, -0.7, 0.08],
    spread: [0.25, 0.2, 0.25],
    gravity: 0.05,
    drag: 0.15,
    size: 0.035,
    sizeEnd: 0.025,
    color: 0xf4f8ff,
  },
  sparks: {
    life: 1.1,
    area: [0.2, 0.1, 0.2],
    velocity: [0, 3.4, 0],
    spread: [1.8, 1.2, 1.8],
    gravity: 9.81,
    drag: 0.4,
    size: 0.03,
    sizeEnd: 0.004,
    color: 0xffb347,
  },
  dust: {
    life: 6,
    area: [5, 3, 5],
    velocity: [0.06, 0.04, -0.02],
    spread: [0.08, 0.05, 0.08],
    gravity: 0,
    size: 0.018,
    sizeEnd: 0.01,
    color: 0xffe8c8,
  },
  petals: {
    life: 4.5,
    area: [6, 3, 6],
    velocity: [0.55, -0.85, 0.2],
    spread: [0.35, 0.25, 0.35],
    gravity: 0.2,
    drag: 0.25,
    size: 0.045,
    sizeEnd: 0.04,
    color: 0xffd0df,
  },
  smoke: {
    life: 3.2,
    area: [0.35, 0.15, 0.35],
    velocity: [0, 0.9, 0],
    spread: [0.28, 0.2, 0.28],
    gravity: -0.25,
    drag: 0.35,
    size: 0.08,
    sizeEnd: 0.34,
    color: 0x9aa4ab,
  },
};

// Seek-deterministic instanced particle system computed strictly from (time, seed, index).
// Marked userData.animated = true so the Cycles bridge samples every subframe.
export function particleField(options = {}) {
  const preset = options.preset ? PRESETS[options.preset] : null;
  if (options.preset && !preset)
    throw Error('Unknown particle preset: ' + options.preset);
  const cfg = {
    count: 200,
    seed: 1,
    life: 2,
    area: [4, 2, 4],
    origin: [0, 0, 0],
    velocity: [0, -1, 0],
    spread: [0.2, 0.2, 0.2],
    gravity: 0,
    drag: 0,
    size: 0.04,
    color: 0xffffff,
    ...preset,
    ...options,
  };
  if (!Number.isInteger(cfg.count) || cfg.count < 1 || !(cfg.life > 0))
    throw Error('particleField requires positive integer count and positive life');
  const sizeEnd = cfg.sizeEnd ?? cfg.size * 0.5;
  const random = seeded(cfg.seed);
  const seeds = Array.from({ length: cfg.count }, () => ({
    phase: random() * cfg.life,
    ox: (random() - 0.5) * cfg.area[0],
    oy: (random() - 0.5) * cfg.area[1],
    oz: (random() - 0.5) * cfg.area[2],
    vx: cfg.velocity[0] + (random() - 0.5) * 2 * cfg.spread[0],
    vy: cfg.velocity[1] + (random() - 0.5) * 2 * cfg.spread[1],
    vz: cfg.velocity[2] + (random() - 0.5) * 2 * cfg.spread[2],
    rx: random() * Math.PI * 2,
    ry: random() * Math.PI * 2,
    spin: (random() - 0.5) * 4,
  }));

  const ownsGeo = !cfg.geometry;
  const ownsMat = !cfg.material;
  const geometry =
    cfg.geometry ??
    (cfg.preset === 'rain'
      ? new T.BoxGeometry(0.18, 9, 0.18)
      : cfg.preset === 'petals'
        ? new T.PlaneGeometry(1.4, 0.8)
        : new T.IcosahedronGeometry(0.5, 0));
  const material =
    cfg.material ??
    new T.MeshStandardMaterial({
      color: cfg.color,
      roughness: cfg.preset === 'sparks' ? 0.2 : 0.78,
      metalness: 0,
      emissive: cfg.preset === 'sparks' ? new T.Color(cfg.color) : new T.Color(0x000000),
      emissiveIntensity: cfg.preset === 'sparks' ? 3 : 0,
    });

  const mesh = new T.InstancedMesh(geometry, material, cfg.count);
  mesh.name = cfg.preset ? 'particles-' + cfg.preset : 'particles';
  mesh.userData.animated = true;
  mesh.frustumCulled = false;

  const dummy = new T.Object3D();
  function update(time) {
    if (!Number.isFinite(time)) throw Error('particleField.update expects finite time');
    for (let i = 0; i < cfg.count; i++) {
      const p = seeds[i];
      const wrapped = ((time + p.phase) % cfg.life + cfg.life) % cfg.life;
      const u = wrapped / cfg.life;
      const decay = cfg.drag > 0 ? (1 - Math.exp(-cfg.drag * wrapped)) / cfg.drag : wrapped;
      let x = cfg.origin[0] + p.ox + p.vx * decay;
      let y = cfg.origin[1] + p.oy + p.vy * decay - 0.5 * cfg.gravity * wrapped * wrapped;
      let z = cfg.origin[2] + p.oz + p.vz * decay;
      if (cfg.wind) {
        const w = cfg.wind(time, i);
        if (w) {
          x += w.x * wrapped;
          y += w.y * wrapped;
          z += w.z * wrapped;
        }
      }
      const fade = Math.min(1, u / 0.08) * Math.min(1, (1 - u) / 0.12);
      const s = (cfg.size + (sizeEnd - cfg.size) * u) * fade;
      dummy.position.set(x, y, z);
      dummy.rotation.set(p.rx + p.spin * wrapped, p.ry + p.spin * 0.7 * wrapped, 0);
      dummy.scale.setScalar(Math.max(1e-5, s));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  update(0);
  return {
    mesh,
    update,
    dispose() {
      if (ownsGeo) geometry.dispose();
      if (ownsMat) material.dispose();
      mesh.dispose();
    },
  };
}
