import * as T from 'three';
import { trail, V } from './climb.js';
import { noise, skyNoise } from './alps.js';
import { Growth, tau, frame, leaf, sin, cos, tint } from './growth.js';
import { ease, seeded } from './motion.js';
const { abs, max, min, pow, sqrt } = Math;
export function garden(scene, time, seed, edge) {
  const r = seeded(seed + 3),
    sign = () => r() * 2 - 1,
    grass = new Growth(),
    bush = new Growth(),
    flowers = new Growth();
  const soil = (x, z) => new V(x, trail(x, z) - 0.008, z);
  function shape(x, z) {
    const a = abs(z) - edge(x);
    const bed = 0.47 + 0.22 * noise(x * 1.18, z * 2.3) + 0.13 * sin(z * 11 + x * 1.3);
    return max(0.075, 0.16 + bed) * (0.31 + 0.69 * ease(a, -0.08, 0.42)) * (z > 0 ? 0.94 : 1.3);
  }
  // Low meadow, with alternating swaths that bend in a shared gust.
  for (let i = 0; i < 25800; i++) {
    const x = -5 + r() * 22,
      z = (r() < 0.55 ? 1 : -1) * (0.41 + r() * 2.89);
    if (abs(z) < edge(x) - 0.02) continue;
    const c = soil(x, z);
    const h = 0.237 * shape(x, z) * (0.6 + 0.94 * r());
    const shade = 0.44 + 0.68 * r() + 0.38 * noise(x * 2, z * 2);
    const lo = tint(0x294716, 0.9 * shade),
      hi = tint([0xa0b928, 0x83b42a, 0xc5c736, 0x629e22, 0x9ac93a][i % 5], shade);
    for (let j = 0; j < 8; j++) {
      const a = r() * tau,
        s = sin(a),
        b = cos(a),
        rad = r() * 0.053,
        size = h * (0.49 + r() * 0.78),
        w = 0.0022 + 0.0061 * r();
      const p = new V(c.x + s * rad, c.y - 0.012, c.z + b * rad);
      const k = p.clone().add(new V(s * size * 0.52 + 0.034, size, b * size * 0.46));
      const d = new V(b * w, 0, -s * w);
      grass.blade(p.clone().add(d), p.clone().sub(d), k, lo, hi, (0.53 * size) / 0.16);
    }
  }
  // Cup-shaped flower petals, broad leaves, separate seed heads and pollen discs.
  function bloom(o, size, palette, kind) {
    const n = new V(sign() * 0.66, 0.48 + 0.52 * r(), r() * 0.81 - 0.16).normalize(),
      [a, b] = frame(n);
    const count = kind === 0 ? 9 : kind === 2 ? 5 : 6;
    const t = r() * tau,
      base = flowers.vertex(o, palette.clone().multiplyScalar(0.62), 1);
    for (let j = 0; j < count; j++) {
      const angle = t + (tau * j) / count,
        petal = size * (0.82 + 0.3 * r()),
        d = a.clone().multiplyScalar(cos(angle)).addScaledVector(b, sin(angle));
      const side = a.clone().multiplyScalar(-sin(angle)).addScaledVector(b, cos(angle));
      const tip = o
        .clone()
        .addScaledVector(d, petal)
        .addScaledVector(n, petal * (0.1 + r() * 0.18 + (kind === 2 ? 0.36 : 0)));
      const left = o
          .clone()
          .lerp(tip, 0.66)
          .addScaledVector(side, petal * (kind === 0 ? 0.19 : 0.43)),
        right = o
          .clone()
          .lerp(tip, 0.67)
          .addScaledVector(side, -petal * (kind === 0 ? 0.19 : 0.45));
      const col = palette.clone().multiplyScalar(0.77 + 0.54 * r());
      const i = flowers.vertex(left, col, 1),
        k = flowers.vertex(tip, col.clone().multiplyScalar(1.19), 1),
        l = flowers.vertex(right, col, 1);
      flowers.tri(base, i, k);
      flowers.tri(base, k, l);
    }
    const disc = kind === 2 ? tint(0x472635) : tint(0xffae12, 1.32);
    const h = flowers.vertex(o.clone().addScaledVector(n, 0.27 * size), disc, 1);
    for (let k = 0; k < 6; k++) {
      const angle = (k * tau) / 6;
      flowers.vertex(
        o
          .clone()
          .addScaledVector(n, 0.132 * size)
          .addScaledVector(a, 0.32 * size * cos(angle))
          .addScaledVector(b, 0.32 * size * sin(angle)),
        disc,
        1,
      );
      flowers.tri(h, h + 1 + k, h + 1 + ((k + 1) % 6));
    }
  }
  const palette = [0xfff9e0, 0xffc319, 0xfe4535, 0x9072ff, 0xfc7aa9, 0x4e76fc, 0xff9f12];
  for (let i = 0; i < 498; i++) {
    const xx = -4.4 + 22.35 * r(),
      zz = (r() < 0.54 ? 1 : -1) * (0.606 + r() * 2.7);
    const pick = r(),
      kind =
        pick < 0.23
          ? 0
          : pick < 0.45
            ? 1
            : pick < 0.55
              ? 2
              : pick < 0.76
                ? 3
                : pick < 0.83
                  ? 4
                  : pick < 0.91
                    ? 5
                    : 6;
    const spike = kind === 3 || kind === 5,
      petals = tint(palette[kind], 0.98 + 0.56 * r());
    for (let j = 0; j < (spike ? 5 : 8); j++) {
      const x = xx + sign() * 0.26,
        z = zz + sign() * 0.14;
      if (abs(z) < edge(x) + 0.045 || r() < 0.18) continue;
      const h = (0.198 + 0.156 * r()) * (spike ? 1.21 : 0.89) * (0.65 + 0.4 * shape(x, z));
      const o = soil(x, z),
        head = o.clone().add(new V(sign() * 0.078, h, sign() * 0.069));
      const green = tint(r() < 0.5 ? 0x52872c : 0x81a924);
      const stem = new V(0.0035, 0, 0.002);
      const f = bush.vertex(o.clone().add(stem), green, 0.1),
        k = bush.vertex(o.clone().sub(stem), green, 0.1);
      const g = bush.vertex(head.clone().add(stem), green, 1),
        l = bush.vertex(head.clone().sub(stem), green, 1);
      bush.tri(f, k, l);
      bush.tri(f, l, g);
      for (let a = 0; a < 5; a++) {
        const theta = a * 2.4 + xx;
        leaf(
          bush,
          o.clone().lerp(head, 0.089 * a),
          new V(0.083 * cos(theta), 0.02 + r() * 0.082, 0.076 * sin(theta)),
          0.012 + r() * 0.014,
          green,
          0.48,
        );
      }
      if (spike) {
        for (let a = 0; a < 23; a++) {
          const u = a / 23,
            dir = a * 2.39996 + j;
          const side = new V(0.012 * sin(dir), 0, -0.012 * cos(dir)),
            p = head.clone().lerp(o, 0.48 * (1 - u));
          const tip = p
            .clone()
            .add(new V(cos(dir) * (0.037 - 0.024 * u), 0.021, sin(dir) * (0.037 - 0.024 * u)));
          const hi = petals.clone().lerp(tint(0xe2d8ff), u * 0.74);
          const a1 = flowers.vertex(p, petals, 1),
            a2 = flowers.vertex(tip.clone().add(side), hi, 1),
            a3 = flowers.vertex(tip.clone().sub(side), hi, 1);
          const a4 = flowers.vertex(tip.clone().add(new V(0, 0.014, 0)), hi, 1);
          flowers.tri(a1, a2, a4);
          flowers.tri(a1, a4, a3);
          flowers.tri(a2, a3, a4);
        }
      } else bloom(head, (kind === 2 ? 0.047 : 0.032) * (0.68 + r() * 0.69), petals, kind);
    }
  }
  grass.mesh(scene, time, 0.044, true, 0.155);
  bush.mesh(scene, time, 0.035, true, 0.13);
  flowers.mesh(scene, time, 0.035, true, 0.25);
  // Shards and scree with material variation along the trail, including grit near the boots.
  for (let j = 0; j < 6; j++) {
    const geo = new T.IcosahedronGeometry(1, 1 + (j % 2)),
      a = geo.attributes.position;
    for (let k = 0; k < a.count; k++) {
      const x = a.getX(k),
        y = a.getY(k),
        z = a.getZ(k),
        w = 0.89 + 0.23 * noise(x * 5 + y * 8, z * 3 + j * 12);
      a.setXYZ(k, w * x, 0.86 * w * y, w * z);
    }
    geo.computeVertexNormals();
    const rock = new T.MeshStandardMaterial({ roughness: 0.88, flatShading: false });
    rock.userData.role = 'rock';
    rock.onBeforeCompile = (s) => {
      s.vertexShader =
        'varying vec3 crag;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\ncrag=position;',
        );
      s.fragmentShader =
        'varying vec3 crag;\n' +
        skyNoise +
        '\n' +
        s.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
       float w=sin(dot(crag,vec3(131.4,400.1,62.29)));
       diffuseColor.rgb*=.59+.09*w+.48*vapor(crag.xy*9.14+crag.z*14.)+.17*crag.y;`,
        );
    };
    const count = 620,
      o = new T.InstancedMesh(geo, rock, count),
      m = new T.Object3D();
    for (let i = 0; i < count; i++) {
      const x = -4.7 + 17.8 * r(),
        z = (i % 2 ? 1 : -1) * (i < 514 ? 0.68 * r() : 0.59 + r() * 1.86),
        edgeDist = abs(z) - edge(x);
      const size =
        i < 514
          ? 0.006 + pow(r(), 3.5) * (0.013 + 0.042 * ease(edgeDist, -0.16, 0.03))
          : 0.054 + pow(r(), 5) * 0.282;
      m.scale.set(size, size * (0.28 + 0.68 * r()), size * (0.65 + 0.43 * r()));
      m.position.copy(soil(x, z));
      m.position.y += size * (i < 514 ? 0.35 : 0.12) + 0.005;
      m.rotation.set(sign() * 0.34, r() * tau, sign() * 0.28);
      m.updateMatrix();
      o.setMatrixAt(i, m.matrix);
      o.setColorAt(i, tint(i % 3 ? 0x978e7a : 0x8b827c, 0.53 + 0.85 * r()));
    }
    o.castShadow = o.receiveShadow = true;
    scene.add(o);
  }
}
