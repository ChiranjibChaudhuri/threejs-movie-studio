import * as T from 'three';
import { trail, V } from './climb.js';
import { skyNoise } from './alps.js';
import { seeded, ease } from './motion.js';
import { Growth, sin, cos, tau, tint, frame, leaf } from './growth.js';
const { abs, max, sqrt, pow } = Math;

export function orchard(scene, clock, seed) {
  const wood = new Growth(),
    bloom = new Growth(),
    foliage = new Growth(),
    fir = new Growth();
  const rand = seeded(seed + 181),
    signed = () => 2 * rand() - 1;
  const point = (x, z) => new V(x, trail(x, z) - 0.16, z);
  function tree(x, z, h, pink, scale = 1) {
    const root = point(x, z);
    const bark = pink ? 0x493124 : 0x684133;
    const first = root.clone().add(new V(-0.055 * h, 0.22 * h, 0.025 * h)),
      crotch = first.clone().add(new V(0.051 * h, 0.092 * h, 0.022 * h));
    const limb = (a, b, r, t, side = 7) =>
      wood.branch(a, b, r * h, t * h, tint(bark, 0.66 + 0.68 * rand()), side);
    limb(root, first, 0.054, 0.034, 12);
    limb(first, crotch, 0.037, 0.031, 10);
    for (let i = 0; i < 8; i++) {
      const a = (tau * i) / 8;
      const b = point(x + 0.4 * cos(a), z + 0.4 * sin(a));
      b.y += 0.12;
      limb(root.clone().lerp(first, 0.37), b, 0.018, 0.002, 6);
    }
    function spray(p, r, facing) {
      const lum = 0.71 + (0.24 * (p.y - root.y)) / h + signed() * 0.25;
      const n = Math.round((pink ? 79 : 40) * scale);
      for (let k = 0; k < n; k++) {
        const angle = rand() * tau,
          t = signed(),
          amp = pow(rand(), 0.42);
        const slide = r * amp * sqrt(1 - t * t),
          c = p.clone().add(new V(cos(angle) * slide, r * t * amp * 0.72, sin(angle) * slide));
        const light = lum * (1 + t * 0.37 + 0.24 * cos(angle + 2)) * (0.72 + rand() * 0.47);
        if (!pink || rand() < 0.18) {
          const col = tint(pink ? 0x849c36 : rand() < 0.47 ? 0x7caf26 : 0xb0c948, light);
          leaf(
            foliage,
            c,
            new V(0.12 * cos(angle), 0.068 * signed(), 0.12 * sin(angle)).multiplyScalar(
              0.7 + 0.8 * rand(),
            ),
            0.031 + 0.023 * rand(),
            col,
          );
        } else {
          const tone = rand(),
            col = tint(tone < 0.24 ? 0xf1739d : tone < 0.69 ? 0xffa3c3 : 0xffdae3, light);
          const size = (0.011 + rand() * 0.019) * h * 0.29;
          const dir = new V(signed(), signed(), signed()).normalize();
          const [a, b] = frame(dir);
          const center = bloom.vertex(c, col.clone().multiplyScalar(0.62), 1);
          const count = 5;
          for (let j = 0; j < count; j++) {
            const angle = (j * tau) / count;
            bloom.vertex(
              c
                .clone()
                .addScaledVector(a, cos(angle) * size)
                .addScaledVector(b, sin(angle) * size)
                .addScaledVector(dir, size * (j % 2 ? 0.21 : 0.59)),
              col,
              1,
            );
            bloom.tri(center, center + j + 1, center + ((j + 1) % count) + 1);
          }
        }
      }
    }
    // Directional growth with varied joints and a high branch that catches sun.
    function fan(start, axis, length, r, depth) {
      const end = start.clone().addScaledVector(axis, length * h);
      const bow = new V(signed() * 0.016, signed() * 0.014, signed() * 0.016).multiplyScalar(h);
      const mid = start.clone().lerp(end, 0.53).add(bow);
      limb(start, mid, r, r * 0.77, depth >= 2 ? 7 : 4);
      limb(mid, end, r * 0.8, r * 0.49, depth >= 2 ? 7 : 4);
      if (depth === 0) {
        spray(end, h * (0.043 + 0.023 * rand()), axis);
        if (rand() < 0.62) spray(mid, h * 0.04, axis);
        return;
      }
      const [a, b] = frame(axis),
        phase = rand() * tau;
      for (let j = 0; j < 3; j++) {
        const theta = phase + (tau * j) / 3;
        const dir = axis
          .clone()
          .multiplyScalar(j === 0 ? 1.03 : 0.65)
          .addScaledVector(a, cos(theta) * 0.77)
          .addScaledVector(b, sin(theta) * 0.77);
        dir.y += depth === 1 ? 0.12 : 0.23;
        dir.normalize();
        fan(j === 1 ? mid : end, dir, length * (0.54 + rand() * 0.23), r * 0.53, depth - 1);
      }
    }
    for (let j = 0; j < 9; j++) {
      const a = j * 2.39996 + signed() * 0.26;
      const slope = j < 6 ? 0.32 + rand() * 0.63 : 1.08 + rand() * 1.7;
      fan(
        j < 3 ? first : crotch,
        new V(cos(a), slope, sin(a)).normalize(),
        0.225 + 0.135 * rand(),
        0.016 + rand() * 0.008,
        3,
      );
    }
  }
  tree(12.6, -1.22, 4.72, true);
  tree(-3.35, -1.65, 4.51, true);
  tree(-0.58, -5.13, 2.37, false, 0.57);
  tree(6.43, -5.94, 3.08, true, 0.47);
  tree(14.69, -2.4, 4.16, false, 0.58);
  tree(-3.55, 0.16, 3.01, false, 0.57);
  // Fir trees with tiered, individually tapered needle sprays.
  const tipNoise = seeded(30593);
  for (let k = 0; k < 43; k++) {
    const x = -5 + 21 * rand(),
      z = -4.2 - rand() * 4;
    const base = point(x, z),
      height =
        (x > -0.55 && x < 10.6 ? 1.65 : 2.65) + (x > -0.55 && x < 10.6 ? 1.48 : 3.7) * rand();
    const top = base.clone().add(new V(0.15 * signed(), height, 0.09 * signed()));
    wood.branch(base, top, 0.024 * height, 0.003, tint(0x59462f), 6);
    const green = tint(rand() < 0.5 ? 0x204d30 : 0x366138, 0.7 + 0.47 * rand());
    for (let j = 0; j < 185; j++) {
      const t = 0.17 + (0.82 * j) / 185,
        origin = base.clone().lerp(top, t),
        a = j * 2.3999;
      const s = height * 0.178 * pow(1 - t, 0.81) * (0.49 + 0.6 * rand());
      const d = new V(cos(a), -0.11 - 0.27 * rand(), sin(a)).multiplyScalar(s);
      const b = origin.clone().add(d);
      const color = green.clone().multiplyScalar(0.75 + rand() * 0.45 + t * 0.6);
      const span = new V(-sin(a), 0, cos(a)).multiplyScalar(0.16 * s);
      const bottom = origin.clone().add(new V(0, 0.025 * height, 0));
      fir.blade(b.clone().sub(span), b.clone().add(span), bottom, color, green, 0.07);
      for (let m = 0; m < 10; m++) {
        const sign = m % 2 ? -1 : 1,
          u = 0.12 + 0.086 * m;
        const v = origin.clone().lerp(b, u);
        const start = v.clone().addScaledVector(d, -0.19);
        const end = v
          .clone()
          .addScaledVector(d, 0.08 + 0.26 * tipNoise())
          .addScaledVector(span, sign * (1.7 - 0.9 * u) * (0.46 + tipNoise()));
        end.y += 0.021 * height * (tipNoise() - 0.52) + u * u * height * 0.017;
        const tipColor = color.clone().multiplyScalar(0.62 + tipNoise() * 1.13);
        const upper = v.clone().addScaledVector(span, sign * 0.27);
        upper.y += height * 0.016;
        fir.blade(start, upper, end, green, tipColor, 0.2);
        for (let n = 0; n < 2; n++) {
          const twig = v.clone().lerp(end, tipNoise() * 0.49 + 0.27),
            fork = twig.clone().addScaledVector(d, 0.12 * tipNoise());
          fork.y += 0.014 * height * (0.45 + tipNoise());
          fir.blade(twig, twig.clone().addScaledVector(span, 0.27), fork, green, tipColor, 0.35);
        }
      }
    }
  }
  const trunk = wood.mesh(scene, clock, 0, true);
  const bark = trunk.material,
    prior = bark.onBeforeCompile;
  bark.customProgramCacheKey = () => 'bark';
  bark.onBeforeCompile = (s) => {
    prior(s);
    s.vertexShader =
      'varying vec3 treeP;\n' +
      s.vertexShader.replace(
        'vec3 transformed=springPosition(position);',
        'vec3 transformed=springPosition(position); treeP=position;',
      );
    s.fragmentShader =
      'varying vec3 treeP;\n' +
      skyNoise +
      '\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
     vec2 axis=vec2(treeP.z*.81+treeP.x*.67,treeP.y);
     float stripe=vapor(axis*vec2(36.,6.)+2.12*value2(axis*4.1));
     float scab=value2(axis*vec2(13.,97.));
     diffuseColor.rgb*=.29+1.24*smoothstep(.22,.79,stripe)+.29*scab;
     diffuseColor.rgb+=vec3(.085,.079,.065)*smoothstep(.57,.83,scab)*smoothstep(.5,.79,stripe);`,
      );
  };
  bloom.mesh(scene, clock, 0.029, true, 0.19);
  foliage.mesh(scene, clock, 0.038, true, 0.12);
  fir.mesh(scene, clock, 0.024, true, 0.065);
  // Shed blossoms rotate about the curled base as they fall. A deterministic gust
  // carries the near ones down the path. All transforms can be sampled out of order.
  const curl = new T.BufferGeometry();
  curl.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [
        0, 0, 0, -0.52, 0.23, 0.26, -0.5, 0.69, 0.12, -0.15, 1, 0.23, 0.04, 0.94, 0.17, 0.26, 1,
        0.19, 0.51, 0.67, 0.21, 0.43, 0.27, 0.1, 0, 0.48, -0.13,
      ],
      3,
    ),
  );
  curl.setIndex(Array.from({ length: 8 }, (_, i) => [8, i, (i + 1) % 8]).flat());
  curl.computeVertexNormals();
  const litter = new T.InstancedMesh(
    curl,
    new T.MeshStandardMaterial({ side: T.DoubleSide, color: 0xffdddd, roughness: 0.74 }),
    246,
  );
  litter.material.userData.role = 'petal';
  litter.userData.animated = true;
  scene.add(litter);
  litter.frustumCulled = false;
  const tmp = new T.Object3D(),
    seeds = [];
  for (let i = 0; i < litter.count; i++) {
    const right = i % 2 === 1,
      x = (right ? 10.93 : -2.16) + signed() * 1.8,
      z = -1.31 + signed() * 1.44;
    seeds.push({
      x,
      z,
      y: trail(x, z) + 2.57 + rand() * 1.74,
      size: 0.018 + rand() * 0.022,
      hang: rand() * 18 - 11,
      vx: 0.46 + 0.62 * rand(),
      w: signed() * 0.43 + 0.21,
      a: rand() * tau,
    });
    litter.setColorAt(i, tint(i % 3 ? 0xffe2f0 : 0xff98b0));
  }
  return (t) => {
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i],
        v = t - s.hang;
      const x = s.x + s.vx * v + 0.21 * sin(v * 2.3 + s.a),
        z = s.z + 0.147 * v + s.w * sin(v * 2 + s.a),
        y = s.y - v * 0.51 + 0.106 * sin(4 * v + s.a);
      const size = v <= 0 ? 0 : s.size * ease(v, 0, 0.86) * ease(y - trail(x, z), 0.03, 0.56);
      tmp.position.set(x, y, z);
      tmp.rotation.set(s.a + v * 3.15, s.a - v * 2.4 + sin(v), sin(s.a + t * 2.5));
      tmp.scale.setScalar(Math.max(0.000001, size));
      tmp.updateMatrix();
      litter.setMatrixAt(i, tmp.matrix);
    }
    litter.instanceMatrix.needsUpdate = true;
  };
}
