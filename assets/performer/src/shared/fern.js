import { Vector3 as V, Quaternion as Q } from 'three';
import { ease, pose } from './motion.js';
import { twoBone, orient, positionOf, springTrack } from './kinematics.js';
import flight from './flight.json' with { type: 'json' };

export const { r: radius, catchTime, impacts } = flight;

export function ballistic(t) {
  const u = Math.max(0, Math.min(t, catchTime)) * flight.hz;
  const a = flight.path[Math.floor(u)],
    b = flight.path[Math.ceil(u)],
    f = u % 1;
  return {
    center: new V().fromArray(a).lerp(new V().fromArray(b), f),
    spin: new Q().fromArray(a, 3).slerp(new Q().fromArray(b, 3), f),
  };
}

const meet = ballistic(catchTime);
const load = (t) => ease(t, 0.13, 0.71) - ease(t, 1.17, 1.95);
const lift = (t) => ease(t, 1.21, 2.14);
const relax = (t) => ease(t, 2.06, 2.85);
const recoil = (t) => ease(t, catchTime, 1.2) - ease(t, 1.2, 1.65);
const ear = springTrack((t) => load(t) * 0.6 + recoil(t) - 0.36 * lift(t) + 0.54 * relax(t), 3.6, {
  frequency: 5,
  damping: 0.37,
});
const sway = springTrack(
  (t) => 0.65 * load(t) + 0.33 * recoil(t) - 0.51 * lift(t) + 0.45 * relax(t),
  3.6,
  { frequency: 1.61, damping: 0.42 },
);
const lag = springTrack(sway, 3.6, { frequency: 2.1, damping: 0.48 });
const up = new V(0, 1, 0),
  across = new V(0, 0, 1);
const cup = new V(0, radius + 0.036, 0);

export function performanceRig(root) {
  const bone = (name) => {
    const b = root.getObjectByName(name);
    if (!b?.isBone) throw Error('Missing rig joint ' + name);
    return b;
  };
  const hips = bone('Hips'),
    rest = hips.position.clone();
  const foot = ['R', 'L'].map((s) => positionOf(bone('Ankle' + s)));
  return (time) => {
    const t = Math.max(0, time),
      bend = load(t),
      lifted = lift(t),
      settle = relax(t),
      hit = recoil(t);
    const rise = 0.004 * Math.sin(t * 4.1);
    hips.position
      .copy(rest)
      .add(
        new V(0.067 * bend - 0.013 * lifted, -0.018 - 0.081 * bend - 0.019 * hit + rise, -0.038 * bend),
      );
    hips.rotation.set(0, -0.044 * bend, 0);
    bone('Spine').rotation.set(0.114 * bend + 0.012, -0.08 * bend, -0.088 * bend + 0.026 * lifted);
    bone('Chest').rotation.set(
      0.059 * bend - 0.048 * lifted,
      -0.13 * bend + 0.098 * lifted,
      -0.035 * hit,
    );
    const [pitch, yaw, tilt] = pose(
      [
        [0, -0.05, 0.18, 0.025],
        [0.18, 0.025, 0.36, -0.02],
        [0.58, 0.47, 0.65, -0.09],
        [1.08, 0.28, 0.49, -0.094],
        [1.34, 0.32, 0.38, -0.029],
        [2.04, 0.212, 0.173, 0.072],
        [2.39, 0.206, 0.15, 0.103],
        [2.78, -0.071, -0.245, 0.055],
        [3.19, -0.024, -0.216, -0.055],
        [3.6, -0.041, -0.184, -0.049],
      ],
      t,
    );
    bone('Neck').rotation.set(pitch * 0.36, yaw * 0.39, tilt * 0.39);
    bone('Head').rotation.set(pitch * 0.64, yaw * 0.61, tilt * 0.61);

    let drift = 0;
    for (const [i, s] of ['R', 'L'].entries()) {
      const ankle = bone('Ankle' + s);
      drift = Math.max(
        drift,
        twoBone(bone('Hip' + s), bone('Knee' + s), ankle, foot[i], new V(i ? 0.26 : -0.26, 0, 1)),
      );
      orient(ankle);
    }
    const right = new V(-0.313 - 0.026 * bend, 0.751 - 0.063 * bend + rise, 0.109 + 0.161 * lifted);
    twoBone(bone('ShoulderR'), bone('ElbowR'), bone('WristR'), right, new V(-1, -0.8, -0.65));
    orient(bone('WristR'), new Q().setFromAxisAngle(across, 0.26 - 0.41 * lifted));
    const reach = ease(t, 0.26, 1.026);
    const turn = new Q().setFromAxisAngle(across, -0.34 + 1.59 * reach + 0.18 * lifted);
    const wrist = bone('WristL'),
      paw = bone('PawL');
    const carry = meet.center
      .clone()
      .add(
        new V(
          -0.199 * lifted - 0.042 * hit,
          -0.058 * hit + 0.207 * lifted - 0.088 * settle + rise * lifted,
          0.064 * lifted + 0.034 * hit,
        ),
      );
    const target = carry.clone().sub(cup).sub(paw.position.clone().applyQuaternion(turn));
    const goal = new V(0.324, 0.766, 0.108).lerp(target, reach);
    goal.y -= 0.144 * Math.sin(Math.PI * reach);
    const miss = twoBone(bone('ShoulderL'), bone('ElbowL'), wrist, goal, new V(0.21, -1, -0.62));
    orient(wrist, turn);

    const contact = positionOf(paw).add(cup);
    const { center, spin } = ballistic(t);
    if (t >= catchTime) {
      center.copy(contact);
      spin.premultiply(new Q().setFromAxisAngle(up, 0.55 * (1 - Math.exp(-11 * (t - catchTime)))));
    }
    const blink = Math.max(
      ...[0.62, 1.318, 2.53, 3.24].map(
        (start) => ease(t, start - 0.051, start) - ease(t, start, start + 0.091),
      ),
    );
    const smile = ease(t, 1.62, 2.18) * 0.35 + ease(t, 2.65, 3.22) * 0.65;
    const lookX = 0.88 - 0.62 * lifted - 0.84 * ease(t, 2.35, 2.52);
    const lookY =
      0.08 -
      0.98 * (ease(t, 0.13, 0.51) - ease(t, 0.61, 1.035)) -
      0.42 * bend -
      0.66 * lifted +
      1.02 * ease(t, 2.37, 2.5);
    root.updateMatrixWorld(true);
    return {
      center,
      spin,
      drift,
      contact,
      miss,
      blink,
      smile,
      lookX,
      lookY,
      ear: ear(t),
      sway: sway(t),
      lag: lag(t),
    };
  };
}
