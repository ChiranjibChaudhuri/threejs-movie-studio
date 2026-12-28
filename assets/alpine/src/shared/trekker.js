import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { segments } from './human-detail.js';
import { twoBone, orient } from './kinematics.js';
import { trek, V, signs, phase } from './climb.js';
import { seeded, ease } from './motion.js';
const { cos, sin, pow, abs, PI } = Math;
const Y = new V(0, 1, 0),
  Z = new V(0, 0, 1);
const worldQ = (axis, a) => new T.Quaternion().setFromAxisAngle(axis, a);

export function trekker(scene, { detail = 'standard', motion = 'authored' } = {}) {
  const density = (n, min = 3) => segments(detail, n, min);
  const rand = seeded(134);
  const mat = (color, roughness = 0.87, metalness = 0) =>
    new T.MeshStandardMaterial({ color, roughness, metalness });
  const orange = mat(0xf64d08, 0.65),
    tang = mat(0xff690f, 0.61),
    flame = mat(0xa72c0d),
    black = mat(0x11141c),
    rubber = mat(0x232126),
    belt = mat(0x252426),
    storm = mat(0x243042),
    pants = mat(0x313744),
    leather = mat(0x795038),
    sole = mat(0x393331),
    thread = mat(0xb18155),
    tan = mat(0xb19468),
    teal = mat(0x28535b),
    pine = mat(0x162e35),
    blue = mat(0x42666b),
    silver = mat(0xb5bcc3, 0.32, 0.54),
    carbon = mat(0x39404d, 0.36, 0.43),
    skin = mat(0x7a4434),
    hat = mat(0x25313c),
    strap = mat(0x14191e);
  function put(p, geo, m, x, y, z) {
    const mesh = new T.Mesh(geo, m);
    mesh.position.set(x, y, z);
    p.add(mesh);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
  function group(p, x = 0, y = 0, z = 0) {
    const o = new T.Group();
    p.add(o);
    o.position.set(x, y, z);
    return o;
  }
  function ell(p, m, x, y, z, a, b, c) {
    const r = put(p, new T.SphereGeometry(1, density(24), density(18)), m, x, y, z);
    r.scale.set(a, b, c);
    return r;
  }
  function box(p, m, x, y, z, a, b, c, edge = 0.009) {
    return put(p, new RoundedBoxGeometry(a, b, c, density(2, 1), edge), m, x, y, z);
  }
  function cyl(p, m, x, y, z, r, h, n = 16) {
    return put(p, new T.CylinderGeometry(r, r, h, density(n)), m, x, y, z);
  }
  function cord(p, m, r, ...positions) {
    const path = new T.CatmullRomCurve3(positions.map((v) => new V(...v)));
    return put(
      p,
      new T.TubeGeometry(path, density(Math.max(9, positions.length * 3)), r, density(7)),
      m,
      0,
      0,
      0,
    );
  }
  // Tailored cross sections with stable wrinkles, gathered elastic and stitched ridges.
  function fabric(p, m, rows, crinkle = 0.03, fold = 0, round = 0.89) {
    const attr = [],
      idx = [],
      cols = [],
      uv = [],
      n = density(42);
    const layer = m.clone();
    layer.vertexColors = true;
    const phase = rand() * 10;
    const rings = density(rows.length * 4);
    for (let i = 0; i <= rings; i++) {
      const f = i / rings,
        v = f * (rows.length - 1),
        lo = Math.min(Math.floor(v), rows.length - 2);
      const [y, a, b, dx] = rows[lo].map((c, j) => T.MathUtils.lerp(c, rows[lo + 1][j], v - lo));
      for (let j = 0; j < n; j++) {
        const u = j / n,
          t = u * PI * 2;
        const curve = (h) => Math.sign(h) * pow(abs(h), round);
        const w =
          sin(f * 43 + phase + 2.8 * cos(t * 2 + f * 7)) +
          0.58 * sin(f * 79 - 4 * sin(3 * t + f * 3)) +
          0.39 * sin(t * 7 + phase + f * 31);
        const ridge = sin(fold * 2 * PI * f + 0.4 * cos(t * 3) + 0.22 * sin(t + f * 7));
        const k = 1 + crinkle * (w + 0.42 * sin(t * 11 + f * 7)) + (fold ? 0.038 * ridge : 0);
        const tint =
          (0.9 + 0.1 * rand()) * (1 + crinkle * w * 1.23) * (fold ? 0.93 + 0.09 * ridge : 1);
        attr.push(
          a * curve(cos(t)) * k + dx,
          y + crinkle * 0.13 * sin(5 * t + f * 11),
          b * curve(sin(t)) * k,
        );
        cols.push(tint, tint, tint);
        uv.push(u, f);
        const x = i * n + j,
          r = i * n + ((j + 1) % n);
        if (i < rings) idx.push(x, x + n, r, x + n, r + n, r);
      }
    }
    const g = new T.BufferGeometry();
    g.setIndex(idx);
    g.setAttribute('position', new T.Float32BufferAttribute(attr, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return put(p, g, layer, 0, 0, 0);
  }
  const body = group(scene),
    spine = group(body);
  const legs = [],
    arms = [],
    shafts = [];
  for (const s of signs) {
    const hip = group(body, 0, 0, 0.096 * s),
      knee = group(hip, 0, -0.457),
      foot = group(knee, 0, -0.447);
    legs.push({ hip, knee, foot });
    fabric(
      hip,
      pants,
      [
        [-0.498, 0.037, 0.05, 0],
        [-0.446, 0.081, 0.072, 0.002],
        [-0.365, 0.082, 0.077, -0.004],
        [-0.298, 0.078, 0.084, -0.003],
        [-0.159, 0.1, 0.091, 0.002],
        [-0.054, 0.109, 0.096, -0.012],
        [0.042, 0.092, 0.087, -0.005],
        [0.104, 0.018, 0.043, 0],
      ],
      0.048,
    );
    fabric(
      knee,
      storm,
      [
        [-0.444, 0.062, 0.061, 0.002],
        [-0.34, 0.07, 0.065, -0.003],
        [-0.268, 0.075, 0.065, -0.005],
        [-0.18, 0.083, 0.069, -0.008],
        [-0.091, 0.076, 0.071, 0.002],
        [-0.043, 0.073, 0.071, 0],
        [0.029, 0.069, 0.067, -0.004],
        [0.058, 0.024, 0.05, 0],
      ],
      0.049,
    );
    ell(knee, storm, 0.01, -0.009, 0, 0.071, 0.065, 0.068);
    box(hip, storm, 0, -0.223, s * 0.078, 0.134, 0.145, 0.019, 0.009);
    box(hip, black, 0, -0.17, s * 0.089, 0.122, 0.007, 0.006);
    fabric(
      knee,
      belt,
      [
        [-0.4, 0.083, 0.073, 0],
        [-0.365, 0.079, 0.068, 0],
        [-0.335, 0.076, 0.068, 0],
        [-0.292, 0.068, 0.064, -0.004],
      ],
      0.027,
    );
    // Leather boots with a raised heel, toe cap, tread blocks, pull tab and laces.
    box(foot, sole, 0.046, -0.071, 0, 0.289, 0.038, 0.126, 0.018);
    for (let j = 0; j < 8; j++)
      box(foot, black, -0.083 + j * 0.036, -0.091, 0, 0.027, 0.014, 0.121, 0.003);
    box(foot, leather, 0.039, -0.027, 0, 0.256, 0.082, 0.125, 0.038);
    box(foot, rubber, 0.146, -0.044, 0, 0.091, 0.057, 0.126, 0.025);
    box(foot, leather, -0.007, 0.012, 0, 0.156, 0.126, 0.132, 0.031);
    box(foot, black, -0.075, -0.009, 0, 0.043, 0.099, 0.124, 0.02);
    box(foot, thread, -0.073, 0.048, 0, 0.014, 0.055, 0.02);
    for (let j = 0; j < 4; j++)
      cord(
        foot,
        tan,
        0.003,
        [0.065 + j * 0.01, -0.01, 0.04],
        [0.042 + j * 0.018, 0.061 - 0.016 * j, 0],
        [0.065 + j * 0.01, -0.01, -0.04],
      );
    const shoulder = group(spine, 0, 0.468, s * 0.201),
      elbow = group(shoulder, 0, -0.322),
      hand = group(elbow, 0, -0.352);
    arms.push({ shoulder, elbow, hand });
    fabric(
      shoulder,
      orange,
      [
        [-0.37, 0.031, 0.04, 0],
        [-0.322, 0.078, 0.07, 0],
        [-0.27, 0.073, 0.072, 0],
        [-0.12, 0.09, 0.082, 0],
        [0, 0.094, 0.09, -0.007],
        [0.05, 0.076, 0.072, -0.011],
        [0.083, 0.02, 0.011, 0],
      ],
      0.05,
      6,
    );
    fabric(
      elbow,
      tang,
      [
        [-0.316, 0.053, 0.055, 0],
        [-0.276, 0.058, 0.061, 0],
        [-0.2, 0.071, 0.071, 0],
        [-0.09, 0.073, 0.072, 0],
        [-0.032, 0.078, 0.073, 0],
        [0.017, 0.076, 0.07, 0],
        [0.061, 0.03, 0.044, 0],
      ],
      0.049,
      5,
    );
    ell(elbow, orange, 0, 0, 0, 0.074, 0.055, 0.07);
    cyl(elbow, black, 0, -0.3, 0, 0.057, 0.046);
    cyl(elbow, flame, 0, -0.277, 0, 0.058, 0.018);
    box(shoulder, storm, 0.002, -0.12, 0.084 * s, 0.064, 0.049, 0.008, 0.004);
    box(shoulder, tan, 0, -0.121, 0.089 * s, 0.044, 0.006, 0.003);
    ell(hand, belt, -0.012, 0.001, 0, 0.049, 0.069, 0.043);
    for (let i = 0; i < 4; i++)
      ell(hand, rubber, 0.025, 0.041 - 0.026 * i, 0.002, 0.028, 0.016, 0.031);
    ell(hand, belt, 0.012, 0.045, -0.021 * s, 0.034, 0.023, 0.022);
    const pole = group(scene);
    shafts.push(pole);
    for (const [y, r, h, m] of [
      [0.02, 0.004, 0.042, silver],
      [0.074, 0.006, 0.081, black],
      [0.09, 0.027, 0.006, belt],
      [0.33, 0.006, 0.48, carbon],
      [0.572, 0.008, 0.043, orange],
      [0.747, 0.007, 0.34, black],
      [0.948, 0.013, 0.14, belt],
      [1.095, 0.017, 0.179, leather],
      [1.185, 0.022, 0.031, black],
    ])
      cyl(pole, m, 0, y, 0, r, h);
    cord(
      pole,
      belt,
      0.005,
      [0, 1.18, 0],
      [-0.081, 1.12, 0.009 * s],
      [-0.076, 1.045, 0.01 * s],
      [0, 1.075, 0],
    );
  }
  ell(body, pants, 0, -0.01, 0, 0.137, 0.128, 0.187);
  fabric(
    spine,
    orange,
    [
      [-0.075, 0.129, 0.184, -0.013],
      [-0.02, 0.169, 0.211, -0.015],
      [0.084, 0.16, 0.184, -0.004],
      [0.205, 0.142, 0.183, 0],
      [0.34, 0.153, 0.204, 0],
      [0.473, 0.14, 0.209, -0.009],
      [0.53, 0.109, 0.183, 0],
      [0.574, 0.073, 0.098, 0],
    ],
    0.038,
    10,
  );
  fabric(
    spine,
    belt,
    [
      [0.051, 0.17, 0.201, 0],
      [0.081, 0.167, 0.2, 0],
      [0.112, 0.163, 0.199, 0],
    ],
    0.012,
  );
  const head = group(spine, 0.032, 0.59);
  cyl(head, black, 0, -0.019, 0, 0.084, 0.155);
  ell(head, skin, 0.016, 0.091, 0, 0.107, 0.132, 0.092);
  ell(head, skin, 0.115, 0.082, 0, 0.028, 0.027, 0.018);
  for (let s of signs) {
    ell(head, skin, -0.004, 0.085, 0.087 * s, 0.023, 0.034, 0.013);
    ell(head, black, 0.082, 0.112, 0.054 * s, 0.043, 0.022, 0.036);
    cord(
      head,
      black,
      0.005,
      [0.09, 0.12, s * 0.079],
      [0.015, 0.112, s * 0.096],
      [-0.04, 0.11, s * 0.08],
    );
  }
  fabric(
    head,
    storm,
    [
      [-0.05, 0.127, 0.124, 0],
      [0.01, 0.124, 0.109, 0.01],
      [0.058, 0.112, 0.102, 0.018],
      [0.071, 0.098, 0.096, 0.019],
    ],
    0.046,
  );
  // Ribbed charcoal watch cap and gathered storm collar.
  fabric(
    head,
    hat,
    [
      [0.095, 0.11, 0.099, -0.004],
      [0.135, 0.12, 0.107, -0.003],
      [0.171, 0.119, 0.105, -0.006],
      [0.21, 0.096, 0.093, -0.009],
      [0.243, 0.067, 0.071, -0.02],
      [0.261, 0.037, 0.04, -0.028],
      [0.267, 0.001, 0.001, -0.029],
    ],
    0.011,
  );
  for (let i = 0; i < 66; i++) {
    const a = (i * 2 * PI) / 66;
    const rib = cyl(
      head,
      i % 3 ? hat : storm,
      0.118 * cos(a) - 0.006,
      0.144,
      0.105 * sin(a),
      0.0058,
      0.057,
      6,
    );
    rib.rotation.z = 0.1;
  }
  ell(spine, tang, -0.074, 0.532, 0, 0.153, 0.083, 0.175);
  ell(spine, orange, -0.081, 0.579, 0, 0.142, 0.059, 0.166);
  for (const s of signs) {
    cord(
      spine,
      pine,
      0.031,
      [-0.195, 0.421, s * 0.117],
      [-0.019, 0.541, s * 0.135],
      [0.085, 0.51, s * 0.152],
      [0.136, 0.36, s * 0.144],
      [0.106, 0.206, s * 0.175],
      [-0.165, 0.154, s * 0.186],
    );
    box(spine, pine, -0.015, 0.101, 0.2 * s, 0.19, 0.071, 0.052, 0.02);
  }
  const pack = group(spine, -0.226, 0.277);
  box(pack, pine, 0, 0, 0, 0.221, 0.572, 0.362, 0.083);
  box(pack, teal, -0.035, 0.045, 0, 0.225, 0.472, 0.347, 0.07);
  box(pack, blue, -0.04, 0.261, 0, 0.26, 0.136, 0.388, 0.054);
  box(pack, belt, -0.036, 0.198, 0, 0.25, 0.026, 0.357, 0.012);
  box(pack, pine, -0.059, -0.208, 0, 0.219, 0.153, 0.342, 0.055);
  box(pack, teal, -0.137, -0.007, 0, 0.058, 0.303, 0.285, 0.029);
  for (let s of signs) {
    box(pack, pine, -0.021, -0.066, s * 0.17, 0.171, 0.222, 0.066, 0.033);
    box(pack, black, -0.029, -0.093, s * 0.198, 0.163, 0.018, 0.013);
    box(pack, black, -0.034, 0.087, s * 0.173, 0.189, 0.018, 0.013);
    box(pack, strap, -0.168, -0.003, s * 0.103, 0.017, 0.443, 0.022);
    box(pack, black, -0.17, 0.242, s * 0.103, 0.019, 0.103, 0.025);
    for (let y of [0.124, -0.125, 0.213]) {
      box(pack, black, -0.184, y, s * 0.103, 0.017, 0.046, 0.036, 0.005);
      box(pack, blue, -0.193, y, s * 0.103, 0.004, 0.017, 0.021, 0.002);
    }
    for (let i = -1; i <= 1; i++)
      cord(
        pack,
        thread,
        0.003,
        [-0.176, i * 0.065, 0.091 * s],
        [-0.179, i * 0.065 + 0.066, -0.091 * s],
      );
  }
  box(pack, thread, -0.174, 0.261, 0, 0.008, 0.042, 0.061, 0.004);
  const roll = group(pack, -0.108, 0.367);
  roll.rotation.x = PI / 2;
  cyl(roll, tan, 0, 0, 0, 0.074, 0.451, 36);
  for (let s of signs) {
    for (let i = 1; i < 7; i++)
      put(
        roll,
        new T.TorusGeometry(i * 0.0119, 0.003, density(5), density(36)),
        thread,
        0,
        0.226 * s,
        0,
      ).rotation.x = PI / 2;
    cyl(roll, strap, 0, 0.108 * s, 0, 0.077, 0.029, 32);
    box(pack, strap, -0.068, 0.316, 0.108 * s, 0.197, 0.024, 0.026);
  }
  const bottle = group(pack, -0.021, 0.019, 0.186);
  cyl(bottle, silver, 0, 0, 0, 0.039, 0.155);
  cyl(bottle, black, 0, 0.084, 0, 0.034, 0.023);
  const tails = signs.map((s) => {
    const r = group(pack, -0.182, -0.182, 0.118 * s);
    box(r, strap, 0, -0.084, 0, 0.011, 0.164, 0.018, 0.003);
    return r;
  });
  // Storm flap, draw cords, strap ladder, buckle tongues, compression straps and stitched trim.
  for (const side of signs) {
    const s = side;
    cord(
      pack,
      black,
      0.005,
      [-0.154, 0.174, s * 0.097],
      [-0.153, 0.181, s * 0.133],
      [-0.12, 0.17, s * 0.16],
      [-0.069, 0.162, s * 0.177],
      [0.023, 0.149, s * 0.17],
    );
    for (const y of [0.023, 0.096, -0.119]) {
      box(pack, strap, -0.021, y, s * 0.198, 0.161, 0.019, 0.009, 0.002);
      box(pack, black, -0.001, y, s * 0.207, 0.033, 0.032, 0.013, 0.003);
      box(pack, blue, -0.001, y, s * 0.214, 0.015, 0.014, 0.003, 0.001);
    }
    for (let i = 0; i < 8; i++)
      box(pack, storm, -0.179, 0.161 - 0.04 * i, 0.113 * s, 0.009, 0.013, 0.028, 0.002);
    for (let i = 0; i < 8; i++)
      box(pack, tan, -0.184, 0.156 - 0.04 * i, 0.118 * s, 0.001, 0.002, 0.016, 0.001);
    const thigh = legs[s === 1 ? 0 : 1].hip;
    cord(
      thigh,
      belt,
      0.003,
      [-0.044, -0.11, s * 0.084],
      [-0.036, -0.227, s * 0.089],
      [-0.029, -0.31, s * 0.076],
      [-0.031, -0.416, s * 0.065],
    );
    const ankle = legs[s === 1 ? 0 : 1].foot;
    box(ankle, black, -0.014, 0.055, 0, 0.147, 0.049, 0.137, 0.019);
    box(ankle, thread, -0.086, 0.023, 0, 0.012, 0.079, 0.017, 0.003);
    box(ankle, leather, -0.022, -0.021, 0.061 * s, 0.078, 0.025, 0.012, 0.004);
    box(ankle, sole, 0.029, -0.052, 0.062 * s, 0.206, 0.012, 0.006, 0.003);
    cord(
      ankle,
      thread,
      0.002,
      [-0.053, 0.038, s * 0.067],
      [-0.019, 0.017, s * 0.069],
      [0.048, 0.034, s * 0.062],
    );
    for (let k = 0; k < 3; k++)
      ell(ankle, tan, 0.033 + 0.016 * k, 0.021 - 0.011 * k, 0.057 * s, 0.006, 0.005, 0.005);
  }
  box(pack, pine, -0.153, -0.145, 0, 0.055, 0.108, 0.273, 0.028);
  box(pack, black, -0.185, -0.129, 0, 0.007, 0.011, 0.204);
  box(pack, silver, -0.192, -0.137, -0.081, 0.008, 0.022, 0.006);
  cord(
    pack,
    thread,
    0.003,
    [-0.189, -0.135, -0.08],
    [-0.191, -0.181, -0.094],
    [-0.182, -0.158, -0.071],
  );
  box(pack, storm, -0.181, 0.232, 0, 0.017, 0.039, 0.064);
  box(pack, tan, -0.191, 0.234, 0, 0.005, 0.012, 0.04);
  const textiles = new Set([
    orange,
    tang,
    flame,
    storm,
    pants,
    teal,
    pine,
    hat,
    strap,
    thread,
    tan,
    blue,
  ]);
  const finishes = new Map();
  body.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    if (!finishes.has(m)) {
      const soft = textiles.has(m) || m.vertexColors;
      const physical = new T.MeshPhysicalMaterial({
        color: m.color,
        vertexColors: m.vertexColors,
        roughness: m.roughness,
        metalness: m.metalness,
        side: m.side,
        sheen: soft ? 0.34 : 0,
        sheenColor: m.color,
        sheenRoughness: 0.72,
      });
      physical.userData.role = soft ? 'cloth' : m === skin ? 'skin' : 'gear';
      finishes.set(m, physical);
    }
    o.material = finishes.get(m);
  });
  // Solve a damped follower by sampling the analytic gait at fixed past times.
  // Always rewind from the same offset so seeking does not accumulate drift.
  function loadResponse(t) {
    let x = 0,
      v = 0;
    for (let j = 96; j >= 0; --j) {
      const g = phase(t - j / 120) * 2 * PI;
      const drive = -0.032 * cos(2 * g - 0.42);
      v += (370 * (drive - x) - 19 * v) / 120;
      x += v / 120;
    }
    return x;
  }
  function pose(t) {
    const st = trek(t),
      { w, pelvis } = st;
    body.position.copy(pelvis);
    // Lag the upper body behind the planted hip while the existing IK keeps
    // the poles and boots fixed. Sample by time so direct seeks are identical.
    const natural = motion === 'natural';
    const lag = natural ? phase(t - 0.06) * 2 * PI : w;
    const breath = natural ? 0.008 * sin((2 * PI * t) / 2.7) : 0;
    spine.rotation.set(
      0.039 * sin(lag),
      st.twist + (natural ? 0.016 * sin(lag) : 0),
      st.lean + breath,
      'ZXY',
    );
    pack.rotation.z = 0.031 * cos(2 * w - 0.7);
    pack.rotation.x = -0.041 * sin(w - 0.22);
    pack.position.y = 0.283 + 0.51 * (loadResponse(t) + 0.032 * cos(2 * w - 0.42));
    head.rotation.set(
      0.021 * cos(lag),
      -0.018 + 0.335 * ease(t, 2.3, 4.9) - 0.31 * ease(t, 6, 7.8) - st.twist * 0.74,
      0.15 - breath * 0.65 - 0.04 * sin(lag * 2) + 0.136 * ease(t, 2.7, 4.2),
    );
    body.updateMatrixWorld(true);
    let miss = 0;
    for (const [i, s] of signs.entries()) {
      const { hip, knee, foot } = legs[i],
        { shoulder, elbow, hand } = arms[i],
        { ankle, a } = st.feet[i],
        { tip, grip } = st.hands[i];
      miss = Math.max(miss, twoBone(hip, knee, foot, ankle, new V(1, 0, 0.084 * s)));
      orient(foot, worldQ(Z, a));
      miss = Math.max(miss, twoBone(shoulder, elbow, hand, grip, new V(-1, -0.52, 0.27 * s)));
      const pole = shafts[i];
      pole.position.copy(tip);
      pole.quaternion.setFromUnitVectors(Y, grip.clone().sub(tip).normalize());
      orient(hand, pole.quaternion);
      tails[i].rotation.z = -0.4 + 0.19 * sin(w * 2 + i) + 0.11 * cos(t * 14);
    }
    body.updateMatrixWorld(true);
    return { ...st, miss };
  }
  return { body, pose, legs, arms, shafts };
}
