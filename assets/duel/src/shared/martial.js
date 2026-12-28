import {
  T,
  V,
  TAU,
  group,
  mesh,
  metal,
  orb,
  rod,
  loop,
  wire,
  shell,
  fuse,
  scuff,
  lerp,
} from './art.js';
import { anatomicalLimb } from './anatomy.js';
import { skinResponse, bodyMask } from './skin.js';
import { fighterFace } from './fighter-face.js';

function wraps(p, m, s) {
  orb(p, m.glove, 0.036, 0, 0, 0.081, 0.056, 0.061);
  for (let j = 0; j < 4; j++) {
    const z = s * (j - 1.5) * 0.025;
    orb(p, m.skin, 0.094, -0.01, z, 0.028, 0.041, 0.014, 14);
    orb(p, m.glove, 0.081, 0.018, z, 0.032, 0.031, 0.016, 16);
    orb(p, m.wrap, 0.075, -0.036, z, 0.024, 0.016, 0.013, 12);
  }
  orb(p, m.skin, 0.056, -0.015, s * 0.051, 0.047, 0.023, 0.022).rotation.z = -0.54;
  for (let j = 0; j < 4; j++) {
    const r = loop(
      p,
      j === 2 ? m.edge : m.glove,
      0.019 * j,
      -0.002,
      0,
      0.054 + j * 0.001,
      0.007,
      1,
    );
    r.rotation.x = 0.08;
  }
  fuse(p);
}

function shoes(p, m) {
  orb(p, m.glove, 0.043, -0.024, 0, 0.14, 0.074, 0.076);
  orb(p, m.black, 0.13, -0.047, 0, 0.1, 0.055, 0.076);
  orb(p, m.black, 0.072, -0.081, 0, 0.166, 0.032, 0.09);
  for (let j = 0; j < 5; j++)
    wire(
      p,
      j === 1 ? m.primary : m.wrap,
      [
        [0.028 + j * 0.019, -0.043, -0.07],
        [0.041 + j * 0.019, 0.043 - j * 0.008, 0],
        [0.028 + j * 0.019, -0.043, 0.07],
      ],
      0.009,
    );
  shell(p, m.glove, [
    [0, 0.078, 0.073],
    [0.036, 0.075, 0.075],
    [0.105, 0.069, 0.068],
  ]);
  fuse(p);
}
function tunic(chest, belt, m, dark) {
  const p = chest;
  // The torso narrows at the floating ribs before flaring at the shoulders.
  shell(p, dark ? m.skin : m.black, [
    [-0.063, 0.109, 0.141],
    [0.083, 0.113, 0.136],
    [0.219, 0.12, 0.148],
    [0.362, 0.145, 0.197],
    [0.464, 0.161, 0.214],
    [0.508, 0.139, 0.217],
    [0.548, 0.112, 0.177],
    [0.593, 0.084, 0.09],
    [0.613, 0.07, 0.071],
  ]);
  for (let s of [-1, 1]) {
    orb(p, dark ? m.skin : m.black, 0.068, 0.445, s * 0.081, 0.09, 0.072, 0.105).rotation.x =
      s * 0.13;
    orb(p, dark ? m.skin : m.black, 0, 0.516, s * 0.125, 0.091, 0.067, 0.114).rotation.x = s * 0.2;
  }
  if (dark)
    for (let j = 0; j < 3; j++)
      for (let s of [-1, 1])
        orb(p, m.skin, 0.109 + j * 0.007, 0.193 + 0.079 * j, s * 0.041, 0.028, 0.061, 0.044);
  // Sleeveless crossover gi with a separate collared seam, asymmetric on the challenger.
  for (let s of dark ? [1] : [-1, 1]) {
    const a = group(p);
    const rows = [
      [0.095, 0.134, -s * 0.113],
      [0.18, 0.145, -s * 0.069],
      [0.297, 0.157, -s * 0.006],
      [0.415, 0.176, s * 0.052],
      [0.516, 0.144, s * 0.116],
      [0.587, 0.034, s * 0.118],
      [0.539, -0.099, s * 0.112],
      [0.366, -0.142, s * 0.047],
      [0.136, -0.122, -s * 0.11],
    ];
    // A continuous lapel with a folded edge instead of parallel cords.
    const n = 64,
      k = 20,
      g = new T.PlaneGeometry(1, 1, k, n),
      v = g.attributes.position;
    for (let j = 0; j <= k; j++) {
      const t = j / k - 0.5;
      const points = rows.map(([y, x, z], i) =>
        V(
          x +
            Math.sign(x) * (0.009 - 0.056 * t * t) +
            (s === 1 ? 0.011 : 0) +
            0.0025 * Math.sin(t * 23),
          y,
          z + 0.135 * t,
        ),
      );
      const path = new T.CatmullRomCurve3(points);
      for (let i = 0; i <= n; i++) {
        const pt = path.getPoint(i / n);
        v.setXYZ(i * (k + 1) + j, pt.x, pt.y, pt.z);
      }
      if (j === 1 || j === k - 1)
        wire(
          a,
          m.edge,
          points.map((p) => p.toArray()),
          0.0038,
        );
    }
    g.computeVertexNormals();
    mesh(a, g, dark ? m.primary : m.silk);
  }
  orb(p, m.skin, 0.013, 0.648, 0, 0.073, 0.141, 0.074);
  if (!dark)
    shell(
      p,
      m.black,
      [
        [0.526, 0.136, 0.145],
        [0.553, 0.13, 0.127],
        [0.578, 0.127, 0.12],
        [0.596, 0.121, 0.105],
        [0.618, 0.104, 0.105],
      ],
      16,
      0.016,
    );
  if (!dark) loop(p, m.primary, 0, 0.61, 0, 0.109, 0.005);
  shell(belt, m.trouser, [
    [-0.123, 0.111, 0.175],
    [-0.07, 0.14, 0.183],
    [0.027, 0.143, 0.174],
    [0.121, 0.123, 0.148],
  ]);
  for (let i = 0; i < 5; i++) {
    const r = orb(
      belt,
      i % 2 ? m.sash : m.primary,
      0.014,
      0.041 + i * 0.018,
      0,
      0.149,
      0.032,
      0.178,
    );
    r.rotation.z = 0.1 * Math.sin(i * 3);
  }
  orb(belt, m.sash, 0.13, 0.069, 0.097, 0.05, 0.048, 0.049);
  fuse(p);
  fuse(belt);
}
export function martialOutfit(root, chest, belt, head, arms, legs, dark, model, human) {
  const detail = root.userData.detail;
  const weave = scuff(413, true),
    skinMap = scuff(971);
  const dye = (c, r = 0.73) =>
    new T.MeshPhysicalMaterial({
      color: c,
      metalness: 0,
      roughness: r,
      side: T.DoubleSide,
      map: weave,
      bumpMap: weave,
      bumpScale: 0.0013,
      sheen: 0.31,
      sheenColor: new T.Color(c).lerp(new T.Color(0.55, 0.51, 0.48), 0.27),
      sheenRoughness: 0.76,
    });
  const m = {
    skin: metal(dark ? 0x683422 : 0x8d4f37, 0, 0.47, {
      side: T.DoubleSide,
      bumpMap: skinMap,
      bumpScale: 0.0035,
    }),
    primary: dye(dark ? 0xb81824 : 0x037873),
    silk: dye(dark ? 0x741529 : 0x126768),
    sash: dye(dark ? 0x4b090e : 0x43b9ab),
    edge: dye(dark ? 0xef9233 : 0x85dfc3),
    black: dye(0x11131c),
    glove: dye(0x1c1217, 0.52),
    trouser: dye(dark ? 0x341822 : 0x151f2b),
    wrap: dye(dark ? 0x201c26 : 0xe2cea2),
  };
  tunic(chest, belt, m, dark);
  if (human.skin) skinResponse(m.skin, bodyMask);
  const act = model ? fighterFace(head, model, dark, m, human) : null;
  const muscles = [];
  for (let i = 0; i < 2; i++) {
    const s = 2 * i - 1,
      arm = arms[i],
      leg = legs[i];
    muscles.push(
      anatomicalLimb(root, arm, m.skin, {
        detail,
        socket: () =>
          V(0.017, 0.505, s * 0.091)
            .applyQuaternion(chest.quaternion)
            .add(chest.position),
        upper: 0.327,
        lower: 0.345,
        flex: 0.26,
        profile: [
          [-0.091, 0.001, 0.001],
          [-0.055, 0.064, 0.071],
          [0.014, 0.094, 0.096],
          [0.087, 0.086, 0.085],
          [0.166, 0.077, 0.073],
          [0.235, 0.072, 0.07],
          [0.293, 0.056, 0.057],
          [0.328, 0.059, 0.055],
          [0.402, 0.067, 0.064],
          [0.475, 0.059, 0.056],
          [0.575, 0.046, 0.045],
          [0.663, 0.039, 0.043],
          [0.68, 0.03, 0.04],
        ],
      }),
    );
    muscles.push(
      anatomicalLimb(root, leg, m.trouser, {
        detail,
        upper: 0.461,
        lower: 0.458,
        folds: 0.036,
        profile: [
          [-0.057, 0.07, 0.072],
          [0.052, 0.126, 0.112],
          [0.162, 0.128, 0.116],
          [0.269, 0.112, 0.101],
          [0.395, 0.096, 0.095],
          [0.46, 0.093, 0.088],
          [0.521, 0.091, 0.091],
          [0.637, 0.094, 0.087],
          [0.737, 0.075, 0.073],
          [0.881, 0.061, 0.059],
          [0.901, 0.052, 0.056],
        ],
      }),
    );
    // Dyed fabric armband, woven forearm tape and shin bindings.
    const sleeve = arm[0];
    for (let j = 0; j < 3; j++) {
      let y = -0.101 - 0.022 * j,
        r = 0.091 - 0.001 * j;
      rod(sleeve, j === 1 ? m.sash : m.primary, V(0, y, 0), V(0, y - 0.022, 0), r, r - 0.001, 34);
    }
    for (let j = 0; j < 13; j++) {
      const u = j / 12;
      const r = 0.072 - 0.02 * u,
        t = 0.099 - 0.027 * u;
      const y = -0.101 - 0.018 * j;
      const o = shell(
        arm[1],
        j === 1 || j === 10 ? m.primary : m.wrap,
        [
          [y - 0.022, r + 0.004, r + 0.004],
          [y - 0.019, r + 0.006, r + 0.006],
          [y + 0.003, r + 0.004, r + 0.005],
        ],
        9,
        0.01,
      );
      o.rotation.z = 0.014 * Math.sin(j * 0.48);
      const h = -0.207 - 0.017 * j;
      shell(
        leg[1],
        j === 2 ? m.sash : j % 4 ? m.glove : m.black,
        [
          [h - 0.021, t + 0.004, t + 0.003],
          [h - 0.018, t + 0.006, t + 0.006],
          [h + 0.003, t + 0.005, t + 0.005],
        ],
        12,
        0.008,
      );
    }
    fuse(arm[0]);
    fuse(arm[1]);
    fuse(leg[1]);
    wraps(arm[2], m, s);
    shoes(leg[2], m);
  }
  const original = new Map();
  root.traverse((o) => {
    if (o.isMesh && !original.has(o.material)) original.set(o.material, o.material.color.clone());
  });
  const frost = new T.Color(0x6af6ff);
  function update(f, freeze) {
    for (const limb of muscles) limb.update();
    act?.(f, freeze);
    if (dark)
      for (const [material, base] of original) {
        material.color.copy(base).lerp(frost, 0.94 * freeze);
        if (material.emissive)
          material.emissive.setRGB(0.022 * freeze, 0.168 * freeze, 0.22 * freeze);
      }
  }
  return { update, look: act?.look, cloth: dark ? m.primary : m.sash };
}
