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
  inst,
  set,
  cloud,
} from './art.js';
import { perform } from './performance-ice.js';
export const clash = [
  [58, -0.622, 1.492, 0.089, 0, 1],
  [78, -0.119, 1.218, 0.063, 1, 0.78],
  [95, -0.705, 1.501, 0.116, 0, 1.12],
  [125, 0.005, 1.319, -0.068, 1, 1.3],
  [148, 1.94, 0.179, 0.083, 0, 0.67],
  [215, -0.372, 0.144, -0.27, 0, 0.54],
  [229, -0.077, 1.428, 0.074, 1, 1.14],
  [249, 1.341, 0.121, -0.08, 0, 0.6],
  [295, 1.124, 1.189, 0.104, 1, 0.75],
  [356, 1.346, 1.267, 0.063, 1, 1.75],
];
function shadow(scene) {
  const a = document.createElement('canvas');
  a.height = a.width = 128;
  const b = a.getContext('2d'),
    grad = b.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let [v, alpha] of [
    [0, 0.98],
    [0.21, 0.82],
    [0.5, 0.41],
    [0.81, 0.08],
    [1, 0],
  ])
    grad.addColorStop(v, 'rgba(0,0,0,' + alpha + ')');
  b.fillStyle = grad;
  b.fillRect(0, 0, 128, 128);
  let o = mesh(
    scene,
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      color: 0x070d1b,
      transparent: true,
      map: new T.CanvasTexture(a),
      depthWrite: false,
    }),
  );
  o.rotation.x = -Math.PI / 2;
  return (p, w, d, k) => {
    o.position.set(p.x, 0.007, p.z);
    o.scale.set(w, d, 1);
    o.material.opacity = k;
  };
}
// Closed-form flight in metres with impacts on the court and a shorter second bounce.
function drift(t, y0, v, g, restitution) {
  let t0 = (v + Math.sqrt(v * v + 2 * g * y0)) / g;
  if (t <= t0) return [y0 + t * (v - 0.5 * g * t), t, 1];
  let elapsed = t0,
    bounce = (g * t0 - v) * restitution,
    speed = 0.43,
    run = t0;
  for (let j = 0; j < 4; j++) {
    let s = t - elapsed,
      L = (bounce * 2) / g;
    if (s <= L) return [s * (bounce - 0.5 * g * s), run + s * speed, speed];
    elapsed += L;
    run += L * speed;
    speed *= 0.37;
    bounce *= restitution;
  }
  return [0, run, 0];
}
function fallenSash(scene) {
  const o = group(scene),
    cloth = metal(0xa01920, 0.02, 0.66, { side: T.DoubleSide });
  const coil = loop(o, cloth, 0, 0.012, 0, 0.117, 0.024, 0, 1.31);
  coil.scale.x = 0.88;
  for (let j = 0; j < 2; j++)
    wire(
      o,
      cloth,
      [
        [0.092, 0.012, 0.011],
        [0.131, 0.023, 0.08 * j],
        [0.178, 0.016, 0.056 - 0.133 * j],
        [0.284, 0.007, 0.03 - 0.149 * j],
      ],
      0.017,
    );
  orb(o, cloth, 0.117, 0.024, 0, 0.06, 0.039, 0.044);
  return fuse(o);
}
function crown(scene) {
  let o = group(scene);
  const bronze = metal(0xd29355, 0.81, 0.261),
    iron = metal(0x43364f, 0.61, 0.325);
  loop(o, bronze, 0, 0, 0, 0.158, 0.024);
  loop(o, iron, 0, 0.034, 0, 0.157, 0.023);
  for (let j = 0; j < 9; j++) {
    const t = (j * TAU) / 9;
    rod(
      o,
      j % 2 ? iron : bronze,
      V(0.156 * Math.cos(t), 0.03, 0.156 * Math.sin(t)),
      V(0.199 * Math.cos(t), 0.15 + 0.033 * Math.cos(t * 3), 0.199 * Math.sin(t)),
      0.039,
      0.001,
      6,
    );
  }
  return fuse(o);
}
export function effects(scene, target, motion, martial = false) {
  const random = rng(37575),
    R = () => random() - 0.5;
  const lightning = flat(new T.Color(2.54, 5.1, 8)),
    aqua = flat(new T.Color(0.025, 2.1, 5.4)),
    flame = flat(new T.Color(7, 1.85, 0.25));
  const sapphire = metal(0x5ee1ff, 0.43, 0.164, { emissive: 0x0c527d, flatShading: true });
  const ice = metal(0xc3f8ff, 0.42, 0.19, { emissive: 0x15568c, flatShading: true });
  const violet = flat(new T.Color(2.3, 0.068, 1.16));
  const quadA = Array.from({ length: 6 }, () => shadow(scene));
  const point = add(scene, new T.PointLight(0xb3ebff, 0, 2.4, 2));
  const blacklight = add(scene, new T.PointLight(0xdb134e, 0, 2.76, 2));
  const charge = group(scene),
    orbBase = group(charge),
    spark = spot(charge, 0x32dfff, 0.017, 0.019, 0.081, 1.19, 1.19, 1.42);
  const gem = mesh(orbBase, new T.OctahedronGeometry(0.103, 1), lightning);
  for (let j = 0; j < 4; j++) {
    let a = loop(orbBase, j % 2 ? aqua : lightning, 0, 0, 0, 0.154 + j * 0.018, 0.003, 0, 1.01, 53);
    a.rotation.set(random() * 3, j * 0.874, j * 1.654);
  }
  const swirling = inst(charge, new T.OctahedronGeometry(1), lightning, 138);
  const swirl = Array.from({ length: 138 }, () => [random() * TAU, R(), random(), random()]);
  const beam = group(scene),
    bolts = [];
  for (let j = 0; j < 14; j++) {
    let g = new T.BufferGeometry(),
      p = new T.BufferAttribute(new Float32Array(34 * 3), 3);
    g.setAttribute('position', p);
    const o = add(beam, new T.Line(g, j % 2 ? aqua : lightning));
    o.frustumCulled = false;
    bolts.push(p);
  }
  const ray = inst(beam, new T.OctahedronGeometry(1), aqua, 185);
  const hot = inst(beam, new T.OctahedronGeometry(1), lightning, 94);
  const raydata = Array.from({ length: 185 }, () => [random(), random(), random() * TAU, random()]);
  const wave = group(scene);
  const mist = Array.from({ length: 33 }, () => {
    let o = spot(wave, 0x1171ff, 0, 0, 0, 0.56, 0.85, 0.38);
    return o;
  });
  const boom = add(scene, new T.PointLight(0xffc64f, 0, 2.55));
  const impact = clash.map(([at, x, y, z, c, sz]) => {
    let root = group(scene, x, y, z),
      color = c ? 0x41dfff : 0xfe702f;
    const back = spot(root, color, 0, 0, 0.089, 1.29 * sz, 1.22 * sz, 1),
      ring = loop(root, c ? aqua : flame, 0, 0, 0, 0.34, 0.0037, 2, 1, 42);
    const white = spot(root, c ? 0xceffff : 0xffffc3, 0, 0, 0.146, 1.22 * sz, 0.132 * sz, 1);
    const n = Math.round(51 * sz);
    const splinters = inst(root, new T.OctahedronGeometry(1), c ? lightning : flame, n);
    const sparks = Array.from({ length: n }, () => [
      random() * TAU,
      R() * 6,
      random() * 6.6 + 0.63,
      random(),
      random(),
    ]);
    return { root, at, back, white, sz, splinters, ring, sparks, color };
  });
  const wisps = group(scene);
  const black = spot(wisps, 0xe01866, 0, 0, 0, 1.65, 1.7, 0.62);
  const smoked = [];
  for (let j = 0; j < 62; j++) {
    const a = spot(wisps, 0x12081a, 0, 0, 0, 0.8, 0.8, 1);
    a.material.blending = T.NormalBlending;
    smoked.push([a, random(), random(), random() * TAU, random()]);
  }
  const dust = inst(wisps, new T.OctahedronGeometry(1), violet, 86);
  const arcs = Array.from({ length: 11 }, (_, j) => {
    const g = new T.BufferGeometry(),
      v = new T.BufferAttribute(new Float32Array(40 * 3), 3);
    g.setAttribute('position', v);
    const o = add(wisps, new T.Line(g, j % 3 ? flat(0x290536) : violet));
    o.frustumCulled = false;
    return v;
  });
  // Sample the actual frozen figure's surfaces. Fragments retain the silhouette at the instant of failure.
  target.pose(perform(317, true, motion), 317, 1);
  target.root.updateMatrixWorld(true);
  let anchors = [];
  target.root.traverse((o) => {
    if (!o.isMesh || o.material.transparent) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 19) {
      const p = o.getVertexPosition(i, V()).applyMatrix4(o.matrixWorld);
      if (p.y > 0.018 && p.y < 2.17) anchors.push(p);
    }
  });
  let snow = group(scene),
    crowning = martial ? fallenSash(scene) : crown(scene),
    shadowCrown = shadow(scene);
  const small = new T.OctahedronGeometry(1, 0);
  const n = 870,
    fragments = inst(snow, small, ice, n);
  const frost = inst(snow, new T.ConeGeometry(1, 2, 5), sapphire, 224);
  const debris = Array.from({ length: n }, (_, i) => {
    let p = anchors[Math.floor(random() * anchors.length)],
      sz = 0.012 + 0.077 * random() ** 2;
    let dx = p.x - 1.37,
      dy = p.y - 1.196;
    fragments.setColorAt(
      i,
      new T.Color().setRGB(0.21 + random() * 0.47, 0.48 + random() * 0.51, 0.64 + random() * 0.32),
    );
    return {
      p,
      sz,
      a: random() * 3,
      b: random() * 3,
      c: random() * 3,
      vx: 0.86 + 2 * dx + R() * 4.96,
      vy: 1.37 + dy * 0.65 + R() * 5.77,
      vz: p.z * 3.8 + R() * 6.7,
      tw: R() * 21.3,
    };
  });
  fragments.instanceColor.needsUpdate = true;
  const iceField = Array.from({ length: 224 }, (_, i) => {
    let angle = random() * TAU,
      k = random();
    if (i < 82) {
      let radius = 0.252 + random() * 0.514;
      return [
        1.394 + radius * Math.cos(angle),
        0,
        0.75 * radius * Math.sin(angle),
        angle,
        0.054 + 0.099 * k,
        0.076 + 0.314 * k ** 2,
        random(),
      ];
    }
    const p = anchors[Math.floor(random() * anchors.length)];
    return [p.x, p.y, p.z, angle, 0.023 + k * 0.049, 0.066 + 0.129 * k * k, random()];
  });
  const glints = Array.from({ length: 23 }, (_, i) => [
    spot(snow, 0x54eaff, 0, 0, 0, 0.18, 0.18, 0.71),
    random() * 12,
  ]);
  const flash = spot(scene, 0x7afcff, 1.4, 1.09, 0.24, 3, 2.7, 0.26);
  const vapor = Array.from({ length: 55 }, () => [
    spot(scene, 0x53caff, 0, 0, 0, 0.8, 0.43, 0.5),
    random(),
    random() * TAU,
    random(),
  ]);
  const line = new T.TorusGeometry(1, 0.0056, 6, 70);
  const wake = mesh(scene, line, lightning);
  wake.rotation.x = -Math.PI / 2;
  wake.position.set(1.36, 0.043, 0);
  const ashes = cloud(
    scene,
    new T.PointsMaterial({
      color: new T.Color(0.63, 2.91, 4),
      size: 0.016,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
    1500,
  );
  const grit = Array.from({ length: ashes.count }, () => [random(), R(), random() * TAU, random()]);
  function update(f, a, b, camera) {
    const elapsed = (f - 356) / 24,
      after = f >= 357;
    let heat = 0;
    for (let j = 0; j < 2; j++) {
      const state = [a, b][j],
        k = j && after ? 0 : 1;
      quadA[j * 3](state.hip, 1.82, 0.88, k * clamp(1.48 - state.hip.y));
      for (let i = 0; i < 2; i++)
        quadA[j * 3 + 1 + i](
          state.feet[i],
          0.76,
          0.433,
          0.92 * k * clamp(1.36 - state.feet[i].y * 3.2),
        );
    }
    let pulse = 0;
    boom.intensity = 0;
    for (let hit of impact) {
      let { root, at, back, white, sz, splinters, ring, sparks, color } = hit;
      let t = (f - at) / 24;
      root.visible = t >= 0 && t < 0.689;
      if (!root.visible) continue;
      let v = Math.exp(-t * 13.7);
      if (v > pulse) {
        pulse = v;
        boom.position.copy(root.position).add(V(0, 0.042, 0.45));
        boom.color.setHex(color);
        boom.intensity = (at === 356 ? 0.51 : 1.35) * sz * v;
      }
      // Keep the face and limb visible. Ground contacts scatter grit without a flare.
      const ground = at === 148 || at === 215 || at === 249;
      const energy = ground ? 0 : v * (0.4 + 0.6 * ramp(0, 0.038, t));
      heat = Math.max(heat, energy * sz * 0.021);
      back.material.opacity = 0.57 * energy;
      white.material.opacity = 0.43 * energy;
      ring.scale.setScalar(t * 5.8 + 0.198);
      ring.visible = t > 0.02 && t < 0.16 && at >= 295;
      for (let i = 0; i < sparks.length; i++) {
        let [an, z, speed, l, b] = sparks[i],
          x = Math.cos(an) * speed,
          y = Math.sin(an) * speed;
        let size = (0.004 + b * 0.012) * clamp(1 - t / (0.169 + l * 0.514));
        size *= (ground ? 0.34 : at === 356 ? 0.68 : 0.49) * (0.33 + 0.67 * ramp(0, 0.031, t));
        let d = t + 0.013;
        set(
          splinters,
          i,
          x * d,
          y * d - 4.9 * t * t,
          z * d,
          size,
          size * (1 + speed * 2.5 * clamp(1 - t * 3.83)),
          size,
          0,
          0,
          Math.atan2(y - 9.8 * t, x) - 1.571,
        );
      }
      splinters.instanceMatrix.needsUpdate = true;
    }
    const eclipse = ramp(154, 182, f) * (1 - ramp(204, 222, f));
    wisps.visible = eclipse > 0;
    blacklight.intensity = eclipse * 2.33;
    if (wisps.visible) {
      const q = b.center.clone().lerp(b.hands[1], 1 - ramp(181, 201, f));
      blacklight.position.copy(q).add(V(-0.07, 0.12, 0.251));
      black.position.copy(q);
      black.material.opacity = eclipse * 0.77;
      for (let [o, x, w, z, k] of smoked) {
        let r = (x + f * 0.017) % 1,
          an = z + f * 0.15;
        o.position
          .copy(q)
          .add(
            V(
              r * (0.81 + 1.11 * ramp(181, 191, f)) + 0.29 * Math.sin(an),
              0.51 * Math.sin(z + f * 0.075) + 0.145 * w,
              0.298 * Math.cos(an),
            ),
          );
        let scale = (0.25 + 0.85 * w) * Math.sin(r * Math.PI) * eclipse;
        o.scale.set(scale * 1.49, scale, 1);
        o.material.opacity = 0.91 * eclipse;
      }
      for (let i = 0; i < arcs.length; i++) {
        let v = arcs[i],
          theta = i * 2.3 + f * 0.16;
        for (let j = 0; j < v.count; j++) {
          let s = j / (v.count - 1),
            t = theta - 2.9 * s,
            r = (0.027 + 0.588 * Math.sin(s * 1.71)) * eclipse;
          v.setXYZ(
            j,
            q.x + s * s * (0.66 + 1.31 * ramp(181, 191, f)) + 0.26 * r * Math.cos(t),
            q.y + r * Math.sin(t),
            q.z + r * Math.cos(t),
          );
        }
        v.needsUpdate = true;
      }
      for (let i = 0; i < 86; i++) {
        const [z, r, k] = swirl[i],
          l = (k + f * 0.041) % 1,
          h = 0.0072 * eclipse * (1 - l);
        set(
          dust,
          i,
          q.x + l * 1.71,
          q.y + 0.774 * Math.cos(z + f * 0.157),
          q.z + r,
          h * 9,
          h,
          h,
          0,
          -r * 0.3,
          0.12 * Math.sin(z + f * 0.061),
        );
      }
      dust.instanceMatrix.needsUpdate = true;
    }
    const load = ramp(252, 276, f) * (1 - ramp(311, 325, f)),
      fire = ramp(285, 291, f) * (1 - ramp(308, 317, f)),
      frozen = ramp(294, 317, f);
    const chargePos = a.hands[0]
      .clone()
      .lerp(a.hands[1], 0.5)
      .add(V(0.116, 0.063, 0.023));
    charge.position.copy(chargePos);
    charge.visible = load > 0.005;
    charge.scale.setScalar(0.01 + load * (0.891 + 0.13 * Math.sin(f * 1.71)));
    if (charge.visible) {
      orbBase.rotation.set(f * 0.088, f * 0.174, f * 0.24);
      spark.material.opacity = 1.38 + Math.sin(f * 1.78) * 0.225;
      swirl.forEach(([angle, y, x, d], i) => {
        const t = angle + f * 0.136,
          r = 0.107 + 0.43 * ((x + f * 0.014) % 1);
        let h = 0.005 + d * 0.008;
        set(swirling, i, r * Math.cos(t), y * 0.83 * r, r * Math.sin(t), h, h * 3, h, t, 0, t);
      });
      swirling.instanceMatrix.needsUpdate = true;
    }
    point.position.copy(chargePos).add(V(0, 0.181, 0.18));
    point.intensity = load * 0.975 + fire * 0.63;
    wave.visible = beam.visible = fire > 0.002;
    if (beam.visible) {
      let goal = b.heart.clone().add(V(0, 0.01, 0.052));
      goal.lerpVectors(chargePos, goal, ramp(285, 295, f));
      for (let i = 0; i < bolts.length; i++) {
        const pos = bolts[i];
        for (let j = 0; j < pos.count; j++) {
          const u = j / (pos.count - 1),
            r = (0.036 + i * 0.009) * fire * Math.sin(u * 3.1416),
            t = u * 9.082 + f * 0.428 + i * 1.11;
          pos.setXYZ(
            j,
            lerp(chargePos.x, goal.x, u),
            lerp(chargePos.y, goal.y, u) + r * Math.sin(t) + 0.013 * Math.sin(f + j * 1.7 + i),
            lerp(chargePos.z, goal.z, u) + r * Math.cos(t),
          );
        }
        pos.needsUpdate = true;
      }
      raydata.forEach(([u, k, t, l], i) => {
        let h = (u + f * 0.128) % 1,
          d = (0.056 + 0.194 * l) * fire,
          tick = t + f * 0.347;
        let x = lerp(chargePos.x, goal.x, h),
          y = lerp(chargePos.y, goal.y, h),
          z = lerp(chargePos.z, goal.z, h),
          q = (k * 0.016 + 0.013) * fire;
        set(
          ray,
          i,
          x,
          y + d * Math.cos(tick),
          z + d * Math.sin(tick),
          q * 4.33,
          q,
          q * 0.556,
          tick,
          0.167 * Math.cos(tick),
          -0.14 * Math.sin(tick),
        );
        if (i < hot.count)
          set(
            hot,
            i,
            x,
            y + d * 0.315 * Math.cos(tick),
            z + d * 0.315 * Math.sin(tick),
            q * 7,
            q,
            q * 0.76,
            tick,
            0,
            0.09 * Math.sin(tick),
          );
      });
      ray.instanceMatrix.needsUpdate = hot.instanceMatrix.needsUpdate = true;
      mist.forEach((v, i) => {
        let k = i / mist.length;
        v.position.lerpVectors(chargePos, goal, k);
        v.material.opacity = 0.33 * fire;
      });
    }
    snow.visible = f >= 294;
    const burstTime = Math.max(0, elapsed);
    let t = burstTime < 1.07 ? burstTime * 0.44 : 0.4708 + (burstTime - 1.07) * 1.29;
    wake.visible = after && t < 0.52;
    wake.scale.setScalar(0.25 + t * 9.73);
    flash.visible = f >= 295 && f < 386;
    flash.material.opacity = after
      ? 0.54 * Math.exp(-7.1 * t)
      : frozen * (0.107 + 0.061 * Math.sin(f * 0.41));
    if (after) {
      point.position.set(1.41, 1.087, 0.436);
      point.intensity = 4.08 * Math.exp(-t * 2.94);
      heat += 0.065 * Math.exp(-t * 17);
    }
    if (snow.visible) {
      frost.visible = !after;
      if (!after) {
        iceField.forEach(([x, y, z, a, r, h, b], i) => {
          const k =
            ramp(294 + 15 * b, 302 + 15 * b, f) * (i >= 82 ? (y > 1.38 ? 0.27 : 0.69) : 0.89);
          set(
            frost,
            i,
            x,
            y + 0.46 * k * h,
            z,
            r * k,
            h * k,
            r * k,
            Math.cos(a) * 0.669,
            0,
            Math.sin(a) * 0.67,
          );
        });
        frost.instanceMatrix.needsUpdate = true;
      }
      for (let i = 0; i < n; i++) {
        let { p, sz, a, b, c, vx, vy, vz, tw } = debris[i];
        const stretch = 1 + Math.abs(tw) * 0.077;
        let scale = sz * (i < 223 ? 0.88 : 0.48) * ramp(295 + Math.abs(tw), 309 + Math.abs(tw), f);
        let [h, dx, move] = drift(t, p.y, vy, 9.81, 0.326);
        let px = p.x + vx * dx,
          py = h + scale * 0.72,
          pz = p.z + vz * dx;
        if (!after) {
          px = p.x;
          py = p.y;
          pz = p.z;
          scale *= p.y > 1.35 ? 0.29 : 0.54;
        }
        if (h < 0.01 && after) py = scale * 0.672;
        set(
          fragments,
          i,
          px,
          py,
          pz,
          scale * 0.78,
          scale * stretch,
          scale * 0.645,
          a + tw * dx,
          b + dx * 7,
          c + tw * dx * 0.7,
        );
        if (i < glints.length) {
          let [l, k] = glints[i];
          l.position.set(px, py, pz);
          l.material.opacity = frozen * (0.3 + 0.48 * Math.cos(k + f * 0.398));
        }
      }
      fragments.instanceMatrix.needsUpdate = true;
      if (after) {
        crowning.visible = true;
        const [h, r, v] = drift(t, 1.715, 2.18, 9.81, 0.28);
        crowning.position.set(1.546 + 0.382 * r, h + 0.041, 0.007 + 0.221 * r);
        crowning.rotation.set(
          lerp(0, 6.283, ramp(0, 0.863, t)),
          t < 1.36 ? t * 5 : 6.8,
          Math.sin(t * 8) * 0.43 * v,
        );
        shadowCrown(crowning.position, 0.78, 0.41, clamp(0.89 - 2 * h));
      } else {
        crowning.visible = false;
        shadowCrown(V(), 0, 0, 0);
      }
    } else {
      crowning.visible = false;
      shadowCrown(V(), 0, 0, 0);
    }
    vapor.forEach(([v, x, r, k]) => {
      let u = after ? t : (x + f * 0.017) % 1,
        d = after ? (1.131 + k * 2.43) * t : 0.57;
      v.visible = f >= 294 && t < 1.46;
      v.position.set(
        1.416 + d * Math.cos(r),
        after ? 0.063 + u * 0.314 * x : 0.046 + x * x * 1.55,
        0.012 + d * Math.sin(r),
      );
      v.scale.set(0.33 + 0.695 * k + u * 0.38, 0.211 + 0.272 * u + 0.19 * k, 1);
      v.material.opacity = after ? 0.21 * clamp(1 - t / 1.46) : 0.114 * frozen;
    });
    ashes.array.fill(0);
    for (let i = 0; i < ashes.count; i++) {
      const [l, s, z, k] = grit[i];
      const v = after ? 0.17 + t * (l * 7 + 2) : 0;
      const y = after ? 1.216 + s * 1.66 + v * Math.cos(z) * 0.586 + 1.1 * t - 4.9 * t * t : -10;
      ashes.setXYZ(i, 1.346 + v * (Math.sin(z) + 0.336), y, 2 * v * s + 0.147 * k);
    }
    ashes.needsUpdate = true;
    return heat;
  }
  return { update };
}
