import { martialOutfit } from './martial.js';
import { fitPelvis, solveLimb } from './human-motion.js';
import { segments } from './human-detail.js';
import {
  T,
  V,
  Y,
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
} from './art.js';

function helm(p, m, dark) {
  const { plate, trim, core, glow, black, steel, leather } = m;
  orb(p, black, 0, 0, 0, 0.122, 0.153, 0.112);
  shell(
    p,
    plate,
    [
      [0.019, 0.146, 0.128, -0.006],
      [0.036, 0.149, 0.131, -0.01],
      [0.09, 0.126, 0.119, -0.015],
      [0.125, 0.097, 0.097, -0.02],
      [0.148, 0.051, 0.06, -0.015],
      [0.156, 0.002, 0.003],
    ],
    14,
    0.012,
  );
  shell(
    p,
    trim,
    [
      [0.012, 0.147, 0.132, -0.008],
      [0.023, 0.153, 0.134, -0.008],
      [0.03, 0.147, 0.13, -0.008],
    ],
    14,
    0.008,
  );
  shell(
    p,
    core,
    [
      [-0.148, 0.05, 0.064, 0.042],
      [-0.129, 0.098, 0.092, 0.022],
      [-0.058, 0.125, 0.119, 0.007],
      [-0.031, 0.134, 0.121, 0],
    ],
    16,
    0.028,
  );
  wire(
    p,
    trim,
    [
      [0.15, 0.02, 0],
      [0.117, 0.099, 0],
      [0.026, 0.158, 0],
      [-0.11, 0.123, 0],
      [-0.156, 0.019, 0],
    ],
    0.009,
  );
  for (const s of [-1, 1]) {
    const P = (x, y, z) => [x, y, s * z];
    // Recess the eyes behind the massive brow and hammered cheek plates.
    wire(
      p,
      glow,
      [
        P(0.137, -0.017, 0.016),
        P(0.13, -0.013, 0.043),
        P(0.111, 0.001, 0.082),
        P(0.083, 0.004, 0.105),
      ],
      0.007,
    );
    wire(
      p,
      trim,
      [P(0.158, 0.0, 0.006), P(0.141, 0.011, 0.061), P(0.085, 0.032, 0.115), P(0.014, 0.04, 0.13)],
      0.009,
    );
    lamina(
      p,
      plate,
      [
        P(0.16, -0.036, 0.008),
        P(0.087, -0.013, 0.105),
        P(0.01, -0.071, 0.127),
        P(0.066, -0.146, 0.081),
        P(0.123, -0.151, 0.016),
      ],
      s * 0.009,
    );
    lamina(
      p,
      steel,
      [
        P(0.1, 0.028, 0.106),
        P(-0.015, 0.044, 0.135),
        P(-0.118, 0.008, 0.107),
        P(-0.114, -0.118, 0.106),
        P(-0.038, -0.182, 0.137),
        P(0.037, -0.11, 0.13),
      ],
      s * 0.008,
    );
    wire(
      p,
      trim,
      [
        P(0.156, -0.034, 0.009),
        P(0.091, -0.014, 0.105),
        P(0.034, -0.044, 0.133),
        P(0.01, -0.15, 0.13),
      ],
      0.0045,
    );
    for (let j = 0; j < 4; j++)
      wire(
        p,
        dark ? trim : steel,
        [
          P(0.154 - j * 0.012, -0.047 + j * 0.004, 0.024 + j * 0.02),
          P(0.149 - j * 0.011, -0.092, 0.025 + j * 0.018),
          P(0.124 - j * 0.01, -0.136 + j * 0.006, 0.023 + j * 0.014),
        ],
        0.0036,
      );
    for (let k = 0; k < 3; k++) {
      let a = 0.074 - k * 0.022;
      wire(
        p,
        steel,
        [
          P(0.136, 0.035, 0.038 + k * 0.02),
          P(0.059, 0.137 - k * 0.009, 0.032 + k * 0.02),
          P(-0.088, 0.105 - k * 0.014, 0.045 + k * 0.022),
        ],
        0.004,
      );
    }
    orb(p, trim, -0.042, 0.006, s * 0.13, 0.05, 0.053, 0.016);
    orb(p, core, -0.042, 0.006, s * 0.145, 0.039, 0.042, 0.013);
    orb(p, trim, -0.042, 0.006, s * 0.156, 0.014, 0.014, 0.006);
    if (dark) {
      let prev = V(-0.038, 0.023, s * 0.133);
      for (let i = 1; i <= 15; i++) {
        let t = i / 15,
          pt = V(
            -0.037 - 0.137 * Math.sin(3.45 * t) + 0.055 * t,
            0.027 + 0.302 * t - 0.039 * Math.sin(5.8 * t),
            s * (0.133 + 0.157 * Math.sin(t * 2.7)),
          );
        let a = 0.062 * (1 - (i - 1) / 15);
        rod(
          p,
          i === 2 || i === 5 || i === 11 ? trim : steel,
          prev,
          pt,
          a * 1.05,
          0.062 * (1 - t) + 0.001,
          13,
        );
        prev = pt;
      }
    } else {
      for (let j = 0; j < 5; j++) {
        const x = -0.016 - 0.017 * j,
          y = 0.063 - 0.021 * j,
          z = 0.117 - 0.001 * j;
        lamina(
          p,
          j % 2 ? trim : plate,
          [
            P(x + 0.018, y, z),
            P(x - 0.02, y + 0.066, z + 0.005),
            P(x - 0.196 + j * 0.012, y + 0.227 - j * 0.025, z + 0.05),
            P(x - 0.109, y + 0.033, z + 0.031),
            P(x - 0.06, y - 0.032, z + 0.007),
          ],
          0.008 * s,
        );
        rod(
          p,
          trim,
          V(...P(x, y, z + 0.01)),
          V(...P(x - 0.19 + j * 0.012, y + 0.222 - j * 0.025, z + 0.055)),
          0.006,
          0.001,
        );
      }
    }
  }
  lamina(
    p,
    trim,
    [
      [0.155, 0.075, 0],
      [0.131, 0.025, 0.032],
      [0.17, -0.068, 0],
      [0.131, 0.025, -0.032],
    ],
    0.006,
  );
  orb(p, glow, 0.157, 0.036, 0, 0.011, 0.026, 0.01);
  wire(
    p,
    trim,
    [
      [0.154, -0.047, 0],
      [0.146, -0.115, 0],
      [0.114, -0.159, 0],
    ],
    0.009,
  );
  if (dark) {
    for (let j = -2; j <= 2; j++)
      rod(
        p,
        trim,
        V(0.078, 0.092, 0.04 * j),
        V(0.115, 0.26 - 0.04 * Math.abs(j), 0.084 * j),
        0.027,
        0.001,
        5,
      );
  } else {
    for (let i = 0; i < 18; i++) {
      const t = i / 18;
      rod(
        p,
        i % 4 ? steel : trim,
        V(0.092 - 0.16 * t, 0.11, 0),
        V(0.045 - 0.305 * t, 0.245 - 0.055 * t, 0),
        0.016,
        0.009,
        7,
      );
    }
  }
  fuse(p);
  for (let s of [-1, 1])
    spot(p, dark ? 0xff3259 : 0x6efbff, 0.142, -0.008, 0.059 * s, 0.18, 0.053, 0.8);
}

function torso(p, m, dark, belt) {
  const { plate, trim, steel, leather, core, glow, black } = m;
  shell(
    p,
    leather,
    [
      [-0.064, 0.126, 0.153],
      [0.13, 0.125, 0.147],
      [0.26, 0.13, 0.162],
      [0.48, 0.164, 0.225],
      [0.552, 0.118, 0.198],
      [0.617, 0.083, 0.084],
    ],
    12,
    0.026,
  );
  for (let i = 0; i < 5; i++) {
    let y = 0.088 + i * 0.05,
      r = 0.138 + i * 0.005,
      w = 0.151 + i * 0.004;
    shell(
      p,
      i % 2 ? core : steel,
      [
        [y - 0.009, r, w, 0, 0, 0.03],
        [y, r + 0.015, w + 0.009, 0, 0, 0.03],
        [y + 0.057, r, w],
      ],
      14,
      0.014,
    );
    shell(
      p,
      i % 2 ? plate : trim,
      [
        [y - 0.003, r + 0.017, w + 0.012, 0, 0, 0.034],
        [y + 0.004, r + 0.017, w + 0.014, 0, 0, 0.034],
      ],
      14,
      0.012,
    );
  }
  shell(
    p,
    plate,
    [
      [0.31, 0.151, 0.181, 0.004, 0, 0.07],
      [0.344, 0.164, 0.206, 0.003, 0, 0.045],
      [0.442, 0.177, 0.239, 0.01],
      [0.512, 0.175, 0.248],
      [0.577, 0.138, 0.207],
      [0.603, 0.107, 0.112],
    ],
    12,
    0.018,
  );
  shell(
    p,
    steel,
    [
      [0.543, 0.135, 0.161],
      [0.607, 0.134, 0.166],
      [0.651, 0.14, 0.14],
    ],
    24,
    0.026,
  );
  for (let j = 0; j < 4; j++) {
    let y = 0.59 + j * 0.019;
    orb(p, leather, -0.024, y, 0, 0.153, 0.033, 0.151).rotation.z = 0.065 * Math.sin(j * 2.1);
  }
  for (let s of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const y = 0.34 + i * 0.041;
      wire(
        p,
        i === 0 || i === 4 ? trim : core,
        [
          [0.184, y - 0.025, s * 0.012],
          [0.18 + 0.011 * Math.sin(i * 0.9), y + 0.002, s * 0.068],
          [0.138, y + 0.04, s * 0.159],
          [0.067, y + 0.064, s * 0.205],
        ],
        i % 4 === 0 ? 0.009 : 0.005,
      );
    }
    for (let j = 0; j < 5; j++) {
      orb(p, trim, 0.15, 0.32 + j * 0.044, 0.125 * s, 0.007, 0.007, 0.007, 9);
    }
    for (let j = 0; j < 3; j++) {
      const y = 0.08 - j * 0.06;
      lamina(
        belt,
        j % 2 ? core : plate,
        [
          [0.124, y, s * 0.104],
          [0.023, y, s * 0.176],
          [-0.116, y, s * 0.132],
          [-0.142, y - 0.13, s * 0.164],
          [0.05, y - 0.17, s * 0.221],
          [0.137, y - 0.094, s * 0.135],
        ],
        s * 0.008,
      );
      wire(
        belt,
        trim,
        [
          [0.13, y - 0.09, 0.143 * s],
          [0.04, y - 0.165, 0.221 * s],
          [-0.134, y - 0.129, 0.169 * s],
        ],
        0.006,
      );
    }
  }
  for (let i = 0; i < 2; i++)
    loop(p, i ? trim : core, 0.195, 0.435, 0, i ? 0.074 : 0.087, i ? 0.008 : 0.016, 1);
  const gem = mesh(p, new T.OctahedronGeometry(1), glow, 0.2, 0.435, 0);
  gem.scale.set(0.034, 0.054, 0.035);
  for (let j = 0; j < 12; j++) {
    let t = (j * TAU) / 12;
    rod(
      p,
      trim,
      V(0.206, 0.435 + 0.052 * Math.cos(t), 0.052 * Math.sin(t)),
      V(0.212, 0.435 + 0.069 * Math.cos(t), 0.069 * Math.sin(t)),
      0.004,
      0.001,
      6,
    );
  }
  shell(belt, leather, [
    [0.008, 0.157, 0.192],
    [0.113, 0.153, 0.177],
  ]);
  for (let i = 0; i < 2; i++) loop(belt, trim, 0, 0.01 + i * 0.098, 0, 0.157, 0.007, 0, 1.2);
  for (let i = 0; i < 20; i++) {
    let a = (TAU * i) / 20;
    box(
      belt,
      i % 3 === 0 ? trim : steel,
      0.16 * Math.cos(a),
      0.061,
      0.192 * Math.sin(a),
      0.017,
      0.056,
      0.043,
    ).rotation.y = -a;
  }
  box(belt, trim, 0.166, 0.065, 0, 0.026, 0.093, 0.102);
  box(belt, black, 0.185, 0.065, 0, 0.018, 0.06, 0.076);
  fuse(belt);
  fuse(p);
  spot(p, dark ? 0xf62b63 : 0x41ebff, 0.24, 0.435, 0, 0.31, 0.31, 0.65);
}
function limb(p, m, kind, s) {
  const { plate, trim, steel, leather, core, glow, black } = m;
  const arm = kind < 2,
    upper = kind % 2 === 0,
    r = arm ? (upper ? 0.088 : 0.079) : upper ? 0.115 : 0.096,
    l = arm ? (upper ? 0.325 : 0.343) : 0.457;
  orb(p, leather, 0, -l * 0.48, 0, r * 0.776, l * 0.65, r * 0.741);
  if (p.userData.detail === 'high') {
    // Rounded cuffs around the moving joint, with a raised seam on the outside.
    for (let i = 0; i < 3; i++)
      loop(
        p,
        i === 1 ? steel : leather,
        0,
        -l * (0.88 + i * 0.05),
        0,
        r * (0.87 - i * 0.065),
        0.008,
      );
    const front = arm ? 0.83 : 1.04;
    wire(
      p,
      trim,
      [
        [r * front, -0.051, 0.34 * r * s],
        [r * 1.03, -0.114, 0.26 * r * s],
        [r * 0.93, -0.24, 0.15 * r * s],
        [r * 0.71, -0.8 * l, 0.12 * r * s],
      ],
      0.0034,
    );
  }
  // Armour shells run down the local -Y axis.
  for (let i = 0; i < 3; i++) {
    let a = l * (0.09 + i * 0.235),
      b = l * 0.31,
      u = r * (1.02 - i * 0.08);
    shell(
      p,
      i === 1 && upper ? steel : plate,
      [
        [-a - b, u * 0.94, u * 0.99],
        [-a - b * 0.85, u * 1.04, u * 1.05],
        [-a, u * 0.96, u],
      ],
      10,
      0.036,
      20,
    );
    shell(
      p,
      trim,
      [
        [-a - b, u * 0.96, u],
        [-a - b + 0.01, u * 1.045, u * 1.06],
      ],
      10,
      0.03,
      20,
    );
  }
  for (let i = 0; i < 2; i++) {
    let q = 0.78 + i * 0.11;
    rod(p, i ? steel : core, V(0, -l * q, 0), V(0, -l * (q + 0.07), 0), r * 0.92, r * 0.9, 14);
  }
  if (!upper) {
    orb(p, steel, 0, 0, 0, r * 1.05, r * 1.12, r * 1.04);
    orb(p, trim, 0, 0, s * r * 0.92, r * 0.57, r * 0.57, 0.022);
    orb(p, core, 0, 0, s * r * 1.09, r * 0.4, r * 0.4, 0.02);
    orb(p, plate, 0.075, 0, 0, r * 0.59, r * 1.24, r * 0.8);
    wire(
      p,
      trim,
      [
        [0, -0.06, s * r * 1.12],
        [0, -l * 0.42, s * r * 1.04],
        [0, -l * 0.86, s * r * 0.86],
      ],
      0.007,
    );
    if (arm)
      for (let j = 0; j < 3; j++)
        rod(
          p,
          j === 1 ? trim : steel,
          V(-0.054, -0.067 - j * 0.075, 0),
          V(-0.115, -0.001 - j * 0.069, 0.025 * s),
          0.022,
          0.001,
          6,
        );
  }
  if (kind === 0) {
    orb(p, core, 0, 0, 0, 0.132, 0.121, 0.131);
    shell(
      p,
      plate,
      [
        [-0.07, 0.142, 0.15, 0, s * 0.018],
        [-0.012, 0.156, 0.159, 0, s * 0.021],
        [0.071, 0.143, 0.135, 0, s * 0.025],
        [0.13, 0.083, 0.091, 0, s * 0.019],
        [0.14, 0.005, 0.004],
      ],
      12,
      0.016,
    );
    for (let j = 0; j < 2; j++)
      loop(p, trim, 0, -0.069 + j * 0.066, s * 0.02, 0.145 + j * 0.011, 0.008);
    for (let i = 0; i < 9; i++) {
      let a = (i * TAU) / 9;
      orb(
        p,
        trim,
        0.157 * Math.cos(a),
        -0.035,
        0.166 * Math.sin(a) + s * 0.02,
        0.009,
        0.009,
        0.009,
        8,
      );
    }
  }
  fuse(p);
}
function hand(p, m, s) {
  orb(p, m.leather, 0.019, 0, 0, 0.086, 0.069, 0.064);
  orb(p, m.plate, 0.026, 0.034, 0.022 * s, 0.082, 0.047, 0.054);
  for (let i = 0; i < 4; i++) {
    let z = s * (i - 1.5) * 0.027;
    orb(p, m.steel, 0.085, -0.014, z, 0.033, 0.051, 0.018, 10);
    orb(p, m.trim, 0.103, 0.014, z, 0.016, 0.021, 0.014, 10);
    if (p.userData.detail === 'high') {
      orb(p, m.plate, 0.083, -0.052, z, 0.031, 0.017, 0.015, 12).rotation.z = 0.19;
      wire(
        p,
        m.core,
        [
          [0.107, 0.002, z - 0.011],
          [0.119, -0.011, z],
          [0.106, -0.025, z + 0.011],
        ],
        0.0024,
      );
    }
  }
  orb(p, m.core, 0.049, -0.003, s * 0.056, 0.051, 0.027, 0.026).rotation.z = -0.54;
  fuse(p);
}
function boot(p, m) {
  orb(p, m.leather, 0.043, -0.024, 0, 0.144, 0.074, 0.085);
  orb(p, m.plate, 0.13, -0.043, 0, 0.102, 0.056, 0.084);
  orb(p, m.black, 0.072, -0.081, 0, 0.166, 0.032, 0.09);
  for (let j = 0; j < 4; j++)
    rod(
      p,
      j === 3 ? m.trim : m.steel,
      V(0.027 + j * 0.025, 0.035 - j * 0.015, -0.073),
      V(0.027 + j * 0.025, 0.035 - j * 0.015, 0.073),
      0.014,
    );
  rod(p, m.core, V(), V(0, 0.106, 0), 0.079, 0.093);
  loop(p, m.trim, 0, 0.077, 0, 0.091, 0.008);
  if (p.userData.detail === 'high') {
    for (let j = 0; j < 3; j++) {
      const x = 0.104 + j * 0.029,
        h = 0.015 - 0.007 * j;
      wire(
        p,
        m.steel,
        [
          [x, -0.062, -0.082],
          [x, -0.013, -0.077],
          [x, h, 0],
          [x, -0.013, 0.077],
          [x, -0.062, 0.082],
        ],
        0.005,
      );
    }
  }
  fuse(p);
}

import { drapery } from './drapery.js';
// Mirroring happens at the figure's root. Solve limbs in the unmirrored space.
function solve(a, b, e, start, target, pole, l1, l2, plane) {
  const axis = target.clone().sub(start).normalize();
  const normal = plane?.clone().addScaledVector(axis, -plane.dot(axis)).normalize();
  if (normal) {
    if (axis.lengthSq() < 1e-12) axis.set(0, -1, 0);
    if (normal.lengthSq() < 1e-10) {
      normal.copy(Math.abs(axis.y) < 0.85 ? V(0, 1, 0) : V(1, 0, 0));
      normal.addScaledVector(axis, -normal.dot(axis)).normalize();
    }
    pole.crossVectors(axis, normal);
  }
  if (plane?.z < 0) normal.negate();
  const { joint: elbow, end } = solveLimb(start, target, pole, l1, l2);
  a.position.copy(start);
  b.position.copy(elbow);
  e.position.copy(end);
  if (normal) {
    // Use a consistent bend plane for both bones and the fist. A shortest-arc
    // rotation from a fixed rest axis can flip by 180 degrees on an overhead reach.
    const y = start.clone().sub(elbow).normalize(),
      z = normal,
      x = y.clone().cross(z).normalize();
    const frame = new T.Matrix4();
    a.quaternion.setFromRotationMatrix(frame.makeBasis(x, y, z));
    y.copy(elbow).sub(end).normalize();
    x.crossVectors(y, z).normalize();
    b.quaternion.setFromRotationMatrix(frame.makeBasis(x, y, z));
    if (plane.z > 0) e.quaternion.setFromRotationMatrix(frame.makeBasis(y.negate(), x, z));
    return end;
  }
  a.quaternion.setFromUnitVectors(V(0, -1, 0), elbow.clone().sub(start).normalize());
  b.quaternion.setFromUnitVectors(V(0, -1, 0), end.clone().sub(elbow).normalize());
  return end;
}
// Support the ellipsoid-shaped sole on its lowest point even on toe-off.
function soleHeight(boot) {
  const n = V(0, 1, 0).applyQuaternion(boot.quaternion.clone().invert());
  return 0.081 * n.y - 0.072 * n.x + Math.hypot(0.166 * n.x, 0.032 * n.y, 0.09 * n.z);
}
export function sentinel(scene, dark, human = {}, model = null) {
  const martial = human.costume === 'martial';
  const root = group(scene),
    sign = dark ? -1 : 1;
  root.scale.x = sign;
  root.userData.detail = human.detail ?? 'high';
  const worn = scuff(557),
    weave = scuff(617, true);
  const mat = (c, w = 0.62, r = 0.391) =>
    metal(c, w, r, {
      map: worn,
      bumpMap: worn,
      bumpScale: 0.0041,
      roughnessMap: worn,
      side: T.DoubleSide,
    });
  const m = {
    plate: mat(dark ? 0x443951 : 0xe1e4db, dark ? 0.79 : 0.63, dark ? 0.38 : 0.32),
    steel: mat(dark ? 0x696379 : 0x4d7683),
    trim: mat(dark ? 0xc38665 : 0xf9b455, 0.78, 0.27),
    black: mat(0x141320, 0.26, 0.57),
    core: mat(dark ? 0x221933 : 0x295465, 0.38, 0.45),
    glow: flat(dark ? 0xff446e : 0x81ffff),
    leather: metal(dark ? 0x341526 : 0x123c46, 0.09, 0.76, {
      map: weave,
      bumpMap: weave,
      bumpScale: 0.002,
      side: T.DoubleSide,
    }),
  };
  m.glow.color.multiplyScalar(3.4);
  const chest = group(root),
    head = group(root),
    belt = group(root);
  if (!martial) {
    torso(chest, m, dark, belt);
    helm(head, m, dark);
  }
  const arms = [],
    legs = [];
  for (let s of [-1, 1]) {
    const q = [group(root), group(root), group(root)],
      l = [group(root), group(root), group(root)];
    if (!martial) {
      for (let j = 0; j < 2; j++) {
        limb(q[j], m, j, s);
        limb(l[j], m, 2 + j, s);
      }
      hand(q[2], m, s);
      boot(l[2], m);
    }
    arms.push(q);
    legs.push(l);
  }
  const outfit = martial
    ? martialOutfit(root, chest, belt, head, arms, legs, dark, model, human)
    : null;
  const cloth = [],
    cols = segments(root.userData.detail, 8),
    rows = segments(root.userData.detail, 20);
  for (let j = 0; j < 4; j++) {
    let g = new T.PlaneGeometry(1, 1, cols, rows);
    const o = mesh(root, g, outfit?.cloth ?? m.leather);
    o.frustumCulled = false;
    cloth.push(g);
  }
  const saved = Object.values(m).map((a) => [a, a.color.clone(), a.metalness, a.roughness]);
  const ice = new T.Color(0x61dfff);
  const wx = (p) => V(p.x * sign, p.y, p.z);
  const safe = (q, pt) => pt.clone().applyQuaternion(q.quaternion).add(q.position);
  let simulate;
  const pose = (data, f, freeze = 0, bake = false) => {
    const { body, far, near, toe, heel } = data;
    const [x, y, lean, yaw, pitch] = body;
    const { weight } = data,
      live = 1 - freeze;
    const air = Math.sin(f * 0.161) * 0.009 * live;
    const breath = weight ? 0.0085 * Math.sin(f * 0.092 + (dark ? 2 : 0)) * live : 0;
    belt.rotation.set(weight?.roll ?? 0, weight?.hips ?? 0, weight ? -0.22 * lean : 0, 'ZYX');
    const goals = [toe, heel].map((F, i) => {
      const s = i * 2 - 1,
        boot = legs[i][2];
      boot.rotation.set(0, i ? -0.42 : 0.13, F[2] ?? 0, 'ZYX');
      const height = soleHeight(boot);
      const ankle = V(F[0], (weight ? height : 0.109) + F[1], F[3] ?? s * 0.178);
      const offset = V(-0.052 * s, 0, s * 0.098).applyQuaternion(belt.quaternion);
      return { offset, ankle, height, planted: F[1] === 0 };
    });
    const origin = V(x, y, weight?.lateral ?? 0);
    const H = weight
      ? fitPelvis(
          origin,
          goals.filter((g, i) => [toe, heel][i][1] < 0.055),
          0.915,
        )
      : origin;
    belt.position.copy(H);
    chest.position.copy(H);
    chest.position.y += breath;
    chest.rotation.set(
      weight ? -0.47 * weight.roll : 0,
      -yaw,
      -(weight?.lean ?? lean) + air,
      'ZYX',
    );
    head.position.copy(safe(chest, V(0.026, martial ? 0.746 : 0.766, 0)));
    head.rotation.set(
      0.04 * Math.sin(f * 0.076) * live,
      (martial ? -0.42 : -0.32) - yaw * 0.14 - (weight?.turn ?? 0),
      -(weight?.pitch ?? pitch) - lean * 0.26 + air,
      'ZYX',
    );
    const center = safe(chest, V(0.005, 0.491, 0));
    const hands = [],
      feet = [],
      contacts = [];
    for (let i = 0; i < 2; i++) {
      const s = 2 * i - 1,
        w = i === 0 ? far : near;
      const extension = weight ? ramp(0.32, 0.63, w[0]) : 0;
      const sh = safe(chest, V(0.052 * extension, 0.497 + 0.022 * extension, 0.229 * s));
      const goal = center.clone().add(V(w[0], w[1] + air, w[2] ?? 0.224 * s));
      if (i === 1 && data.wrist) goal.lerp(data.wrist.hand, data.wrist.mix);
      const hand = solve(
        ...arms[i],
        sh,
        goal,
        V(-0.77, -1, 0.81 * s),
        0.327,
        0.345,
        weight ? V(0.18 * s, 0.24 * s, 1) : null,
      );
      const forearm = hand.clone().sub(arms[i][1].position);
      if (!weight) arms[i][2].rotation.set(s * 0.2, 0, Math.atan2(forearm.y, forearm.x) * 0.77);
      hands.push(wx(hand));
      const { offset, ankle, height, planted } = goals[i];
      const foot = solve(
        ...legs[i],
        H.clone().add(offset),
        ankle,
        V(1, 0.085, 0.435 * s),
        0.461,
        0.458,
        weight ? V(0.42 * s, (i ? -0.83 : -0.06) * s, -1) : null,
      );
      feet.push(wx(foot));
      contacts.push({ planted, clearance: foot.y - height, error: foot.distanceTo(ankle) });
    }
    if (bake) {
      const driver = (bone, spheres) => ({
        position: bone.position.clone(),
        quaternion: bone.quaternion.clone(),
        spheres,
      });
      const sphere = (center, radius) => ({ center: center.clone(), radius });
      const thighs = legs.flatMap(([hip, knee]) =>
        [0.22, 0.52, 0.81].map((t) =>
          sphere(hip.position.clone().lerp(knee.position, t), 0.12 - 0.024 * t),
        ),
      );
      return {
        belt: driver(belt, [sphere(H, 0.145), ...thighs]),
        head: driver(head, [
          sphere(head.position, 0.11),
          sphere(center, 0.163),
          ...arms.map((a) => sphere(a[0].position, 0.117)),
        ]),
      };
    }
    outfit?.update(f, freeze);
    if (simulate) simulate(f);
    else
      for (let j = 0; j < cloth.length; j++) {
        const a = cloth[j].attributes.position;
        for (let i = 0; i < a.count; i++) {
          let t = Math.floor(i / (cols + 1)) / rows,
            u = (i % (cols + 1)) / cols - 0.5,
            v = j % 2 === 0 ? 1 : -1;
          let tab = j >= 2,
            z = v * (tab ? 0.078 : 0.144),
            L = (tab ? 0.394 : dark ? 0.983 : 0.85) * (1 + 0.065 * Math.cos(u * 6 + j * 0.55));
          if (martial) L = (tab ? 0.284 : 0.423) * (1 + 0.07 * Math.sin(j * 2 + u));
          let q = safe(
            tab || martial ? belt : chest,
            V(tab ? 0.145 : -0.116, tab || martial ? 0.082 : 0.57, z),
          );
          if (weight) q.x += weight.trail * t * t * (tab ? 0.35 : 1);
          const wave = Math.sin(f * 0.18 - 6 * t + j * 0.7 + u) * 0.058;
          let X =
            q.x +
            (tab ? 0.022 + wave * 0.38 : -t * (0.471 + 0.17 * Math.sin(t * 2 + f * 0.13)) + wave) *
              t;
          let Y = q.y - L * t + (tab ? 0 : 0.16 * t * t + wave * 1.15 * t);
          let Z =
            q.z +
            u * (martial ? 0.091 : tab ? 0.145 : 0.289) * (1 + 0.5 * t) +
            (tab ? 0.05 : 0.095) * t * v +
            Math.sin(t * 9 + u * 13 - j * 0.7 + f * 0.12) * 0.021;
          a.setXYZ(i, X, Math.max(0.02, Y), Z);
        }
        a.needsUpdate = true;
        cloth[j].computeVertexNormals();
      }
    if (dark && !martial)
      for (const [p, c, w, r] of saved) {
        p.color.copy(c).lerp(ice, freeze * 0.87);
        if (p.isMeshStandardMaterial) {
          p.metalness = lerp(w, 0.38, freeze);
          p.roughness = lerp(r, 0.18, freeze);
          p.emissive.setRGB(0.03 * freeze, 0.095 * freeze, 0.135 * freeze);
        }
      }
    return {
      head: wx(head.position),
      hands,
      feet,
      contacts,
      hip: wx(H),
      center: wx(center),
      heart: wx(safe(chest, V(0.17, 0.43, 0))),
    };
  };
  function bakeMotion(perform, sideStep) {
    if (!martial || !human.dynamics) return;
    const frames = [];
    // 72 Hz across the whole edit. Absolute samples are identical on either side
    // of a cut, even when jobs render the shots on independent workers.
    for (let i = 0; i <= (dark ? 317 : 432) * 3; i++) {
      const f = i / 3;
      const data = pose(perform(f, dark), f, dark ? ramp(295, 312, f) : 0, true);
      data.belt.offsetZ = data.head.offsetZ = dark ? sideStep(f) : 0;
      frames.push(data);
    }
    simulate = drapery(root, cloth, outfit, dark, human.dynamics === 'full', frames);
  }
  return { root, pose, bakeMotion, look: outfit?.look };
}
