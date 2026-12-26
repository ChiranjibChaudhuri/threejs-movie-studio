import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { pose, ease } from './motion.js';

const sun = 0xff9c20,
  pale = 0xffe6b1,
  ink = 0x20233b,
  copper = 0x9e4826;
const led = new T.MeshBasicMaterial({ color: 0x98fff8, toneMapped: false });
function add(p, o, x, y, z) {
  p.add(o);
  o.position.set(x, y, z);
  return o;
}
function joint(p, ...xyz) {
  return add(p, new T.Group(), ...xyz);
}
function part(p, geo, c, ...xyz) {
  const mat = c.isMaterial
    ? c
    : new T.MeshStandardMaterial({ color: c, roughness: 0.33, metalness: 0.19 });
  const o = add(p, new T.Mesh(geo, mat), ...xyz);
  o.castShadow = o.receiveShadow = !c.isMaterial;
  return o;
}
function shell(p, c, x, y, z, w, h, d, r) {
  return part(p, new RoundedBoxGeometry(w, h, d, 4, r), c, x, y, z);
}
function ball(p, c, x, y, z, r) {
  return part(p, new T.SphereGeometry(r, 24, 16), c, x, y, z);
}
function drum(p, c, x, y, z, r, h) {
  return part(p, new T.CylinderGeometry(r, r, h, 36), c, x, y, z);
}

// Speech poses [frame at 24 fps, open, round, smile] from the dry line.
const line = [
  [0, 0, 0, 0.38],
  [6, 0, 0.1, 0.25],
  [9, 0.96, 1, 0],
  [12, 0.88, 1, 0],
  [16, 0.23, 0.7, 0],
  [21, 0, 0, 0.26],
  [38, 0, 0.1, 0.31],
  [41, 0.54, 0.88, 0],
  [42, 0.44, 0.83, 0],
  [44, 0, 0.25, 0.04],
  [46, 1, 0.42, 0.08],
  [49, 0.5, 0.21, 0.25],
  [51, 0.03, 0, 0.25],
  [54, 0.08, 0, 0.38],
  [56, 0.83, 0, 0.82],
  [58, 0.7, 0, 0.94],
  [61, 0.21, 0, 1],
  [64, 0.07, 0, 0.95],
  [68, 0, 0, 1],
  [89, 0, 0, 1],
];

export function pip(scene) {
  const root = joint(scene, -0.82, 0, 0);
  const body = joint(root, 0, 0.54, 0);
  shell(body, sun, 0, 0.12, 0, 0.78, 0.69, 0.6, 0.2);
  shell(body, ink, 0, 0.13, -0.29, 0.6, 0.48, 0.3, 0.08);
  shell(body, pale, 0, 0.13, 0.267, 0.49, 0.34, 0.11, 0.055);
  shell(body, copper, 0, 0.16, 0.319, 0.3, 0.115, 0.04, 0.02);
  for (const x of [-0.09, 0, 0.09]) shell(body, led, x, 0.16, 0.341, 0.055, 0.063, 0.015, 0.006);
  drum(body, ink, 0, 0.49, 0, 0.24, 0.2);
  drum(body, 0xcc4228, 0, 0.45, 0, 0.42, 0.117);
  const head = joint(body, 0, 1.02, 0);
  shell(head, sun, 0, 0, 0, 1.47, 1.075, 0.99, 0.32);
  shell(head, copper, 0, -0.02, 0.308, 1.388, 0.901, 0.43, 0.212);
  shell(head, pale, 0, -0.02, 0.33, 1.347, 0.868, 0.424, 0.21);
  shell(head, 0x0b1628, 0, -0.015, 0.372, 1.273, 0.79, 0.397, 0.198);
  const eyes = [],
    arms = [];
  for (const side of [-1, 1]) {
    const ear = joint(head, side * 0.7, 0, -0.02);
    ear.rotation.z = (-side * Math.PI) / 2;
    drum(ear, ink, 0, 0, 0, 0.286, 0.168);
    drum(ear, copper, 0, 0.086, 0, 0.24, 0.078);
    drum(ear, pale, 0, 0.13, 0, 0.181, 0.047);
    drum(ear, sun, 0, 0.16, 0, 0.087, 0.028);
    const eye = joint(head, side * 0.224, 0.054, 0.58);
    shell(eye, led, 0, 0, 0, 0.104, 0.207, 0.033, 0.016);
    for (const y of [-0.095, 0.095]) ball(eye, led, 0, y, 0, 0.052).scale.z = 0.32;
    const brow = shell(head, led, side * 0.226, 0.252, 0.573, 0.166, 0.029, 0.02, 0.01);
    eyes.push({ side, eye, brow });
    for (let i = 0; i < 3; i++)
      shell(
        head,
        new T.MeshBasicMaterial({ color: 0xff8864 }),
        side * (0.39 + i * 0.051),
        -0.123,
        0.573,
        0.022,
        0.056,
        0.012,
        0.005,
      ).rotation.z = -0.35;
    const boot = joint(root, side * 0.233, 0, 0);
    boot.rotation.y = side * 0.19;
    drum(boot, ink, 0, 0.331, 0, 0.106, 0.42);
    drum(boot, copper, 0, 0.288, 0, 0.142, 0.084);
    shell(boot, sun, 0, 0.169, 0.049, 0.379, 0.282, 0.55, 0.104);
    shell(boot, ink, 0, 0.068, 0.05, 0.397, 0.11, 0.57, 0.045);
    const arm = joint(body, side * 0.39, 0.297, 0);
    ball(arm, ink, 0, 0, 0, 0.145);
    drum(arm, pale, 0, -0.184, 0, 0.104, 0.25);
    const elbow = joint(arm, 0, -0.351, 0);
    ball(elbow, ink, 0, 0, 0, 0.119);
    drum(elbow, sun, 0, -0.189, 0, 0.128, 0.24);
    drum(elbow, copper, 0, -0.295, 0, 0.132, 0.044);
    const hand = joint(elbow, 0, -0.418, 0);
    shell(hand, ink, 0, 0, 0, 0.26, 0.19, 0.24, 0.07);
    for (let j = -1; j <= 1; j++)
      shell(hand, pale, -0.013, -0.103, j * 0.085, 0.145, 0.136, 0.078, 0.038);
    ball(hand, pale, -side * 0.11, 0.02, 0.096, 0.072);
    arms.push({ arm, elbow, hand, side });
  }
  const antenna = joint(head, -0.29, 0.495, -0.03);
  drum(antenna, copper, 0, 0.026, 0, 0.096, 0.099);
  drum(antenna, ink, 0, 0.198, 0, 0.024, 0.32);
  const bulb = ball(antenna, new T.MeshBasicMaterial({ color: 0xff7744 }), 0, 0.379, 0, 0.088);
  const mouth = joint(head, 0, -0.174, 0.583);
  const dots = Array.from({ length: 60 }, () => ball(mouth, led, 0, 0, 0, 0.013));
  const handPoint = new T.Vector3();
  function act(time) {
    const lift = ease(time, 1.09, 2.97) - 0.52 * ease(time, 7.55, 9.5);
    const wonder = ease(time, 3.14, 3.48) - 0.72 * ease(time, 3.77, 4.3) + 0.61 * ease(time, 4.2, 4.74);
    const up = ease(time, 4, 4.85) + 0.5 * ease(time, 6.46, 8.9);
    const breath = 0.017 * Math.sin(3.7 * time);
    body.position.y = 0.536 + breath + 0.038 * wonder;
    body.rotation.y = 0.14 + 0.13 * lift - 0.18 * ease(time, 7, 9);
    body.rotation.z = -0.055 * lift + 0.071 * wonder;
    head.rotation.order = 'YXZ';
    head.rotation.y =
      0.045 +
      0.48 * ease(time, 0.57, 1.32) -
      0.114 * lift +
      0.11 * ease(time, 4.2, 5.1) -
      0.33 * ease(time, 7, 9.54);
    head.rotation.x =
      0.09 -
      0.28 * ease(time, 0.66, 1.47) +
      0.26 * ease(time, 1.62, 2.94) -
      0.098 * wonder -
      0.21 * up +
      0.018 * Math.sin(4 * time);
    head.rotation.z =
      -0.025 - 0.164 * ease(time, 1.57, 2.94) + 0.19 * wonder + 0.03 * Math.sin(2.4 * time);
    antenna.rotation.z = 0.29 + 0.075 * Math.sin(5 * time) + 0.18 * lift - 0.14 * wonder;
    const blink = Math.max(
      ...[0.66, 2.76, 4.085, 6.25, 8.9].map((t) => 1 - ease(Math.abs(time - t), 0, 0.101)),
    );
    for (const { eye, brow, side } of eyes) {
      eye.position.x = side * 0.221 + 0.044 * lift - 0.032 * ease(time, 7, 9);
      eye.position.y = 0.037 + 0.017 * up - 0.022 * lift;
      eye.scale.y = (1 - 0.95 * blink) * (0.79 + 0.13 * wonder);
      brow.position.y = 0.239 + up * 0.004 + side * 0.016 * lift + 0.021 * wonder;
      brow.rotation.z = side * (-0.17 + 0.35 * wonder);
    }
    for (const { arm, elbow, side } of arms) {
      arm.rotation.x = -0.24 - 0.046 * Math.sin(2.8 * time) - (side > 0 ? 0.28 * lift : 0);
      arm.rotation.z = side * (0.34 + (side > 0 ? 0.956 * lift : 0.055 * Math.sin(time * 3)));
      elbow.rotation.z = side * (0.055 + (side > 0 ? 1.037 * lift : 0.08));
      elbow.rotation.x = side > 0 ? -0.96 + 0.59 * lift : -0.96;
    }
    const [open, round, smile] = pose(line, (time - 3) * 24);
    for (const [i, d] of dots.entries()) {
      const theta = (i * 2 * Math.PI) / dots.length,
        x = Math.cos(theta);
      d.position.set(
        x * (0.109 - 0.056 * round + 0.026 * smile),
        Math.sin(theta) * (0.002 + 0.067 * open) + x * x * 0.058 * smile,
        0,
      );
    }
    arms[1].hand.getWorldPosition(handPoint);
    return handPoint;
  }
  return { root, act, bulb };
}
