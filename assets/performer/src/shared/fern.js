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
// Use fully wrist-bound vertices for a sphere support test. The exact
// surface height depends on hand roll. A fixed socket offset can float.
function palmSupport(root, wrist, paw) {
  const skin = root.getObjectByName('Performer');
  const { position, skinIndex, skinWeight } = skin.geometry.attributes;
  const joint = skin.skeleton.bones.indexOf(wrist);
  const local = new V(),
    points = [];
  for (let i = 0; i < position.count; i++) {
    if (skinIndex.getX(i) !== joint || skinWeight.getX(i) < 0.99999) continue;
    local.fromBufferAttribute(position, i);
    points.push(wrist.worldToLocal(skin.localToWorld(local.clone())));
  }
  if (points.length < 8) throw Error('Grip requires a wrist-bound palm patch');
  return (q) => {
    const offset = paw.position.clone().applyQuaternion(q);
    let top = -Infinity;
    for (const pt of points) {
      local.copy(pt).applyQuaternion(q);
      const d = radius ** 2 - (local.x - offset.x) ** 2 - (local.z - offset.z) ** 2;
      if (d >= 0) top = Math.max(top, local.y + Math.sqrt(d));
    }
    if (!Number.isFinite(top)) throw Error('Paw centre is outside the support patch');
    return top - offset.y;
  };
}
const incoming = meet.center
  .clone()
  .sub(ballistic(catchTime - 0.001).center)
  .multiplyScalar(1000);

export function performanceRig(root, { dispatch = false } = {}) {
  const bone = (name) => {
    const b = root.getObjectByName(name);
    if (!b?.isBone) throw Error('Missing rig joint ' + name);
    return b;
  };
  const hips = bone('Hips'),
    rest = hips.position.clone();
  const foot = ['R', 'L'].map((s) => positionOf(bone('Ankle' + s)));
  const support = palmSupport(root, bone('WristL'), bone('PawL'));
  return (time) => {
    const t = Math.max(0, time),
      bend = load(t),
      lifted = lift(t),
      settle = relax(t),
      hit = recoil(t);
    if (dispatch) {
      root.position.set(0, 0, 0);
      root.rotation.set(0, 0, 0);
      root.updateMatrixWorld(true);
    }
    const stride = dispatch ? ease(t, 2.13, 3.22) : 0;
    const pivot = dispatch ? ease(t, 2.21, 3.15) : 0;
    const weight = dispatch ? 0.062 * (ease(t, 2.07, 2.63) - ease(t, 2.74, 3.19)) : 0;
    const release = dispatch ? ease(t, 3.59, 4.41) : 0;
    const rise = 0.004 * Math.sin(t * 4.1);
    hips.position
      .copy(rest)
      .add(
        new V(
          0.067 * bend - 0.013 * lifted,
          -0.018 - 0.081 * bend - 0.019 * hit + rise - weight,
          -0.038 * bend,
        ),
      );
    hips.rotation.set(0, -0.044 * bend, 0);
    bone('Spine').rotation.set(0.114 * bend + 0.012, -0.08 * bend, -0.088 * bend + 0.026 * lifted);
    bone('Chest').rotation.set(
      0.059 * bend - 0.048 * lifted,
      -0.13 * bend + 0.098 * lifted,
      -0.035 * hit,
    );
    let [pitch, yaw, tilt] = pose(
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
    if (dispatch) {
      const lead = ease(t, 2.04, 2.47);
      yaw +=
        lead * (0.58 - yaw) +
        0.18 * (ease(t, 4.19, 5.58) - ease(t, 6.42, 7.21)) -
        0.84 * ease(t, 6.45, 7.28);
      pitch += lead * (0.32 - pitch) - 0.39 * ease(t, 6.37, 7.21);
      tilt += 0.15 * (ease(t, 4.81, 5.38) - ease(t, 5.72, 6.48));
    }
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
    // Follow the shoulder's weight transfer and leave some elbow flexion.
    const right = positionOf(bone('ShoulderR')).add(
      new V(
        -0.123 - 0.036 * bend,
        -0.309 + 0.046 * lifted + 0.012 * Math.sin(t * 4),
        0.088 + 0.102 * lifted + 0.014 * Math.sin(t * 3),
      ),
    );
    twoBone(bone('ShoulderR'), bone('ElbowR'), bone('WristR'), right, new V(-0.35, -0.32, -1));
    const forearm = positionOf(bone('WristR'))
      .sub(positionOf(bone('ElbowR')))
      .normalize();
    // Let the relaxed paw follow the lower arm, with a gravity-biased bend.
    const relaxed = forearm.lerp(new V(-0.075 - 0.1 * bend, -1, 0.035), 0.62).normalize();
    orient(
      bone('WristR'),
      new Q().setFromUnitVectors(bone('PawR').position.clone().normalize(), relaxed),
    );
    const reach = ease(t, 0.26, 1.026) - 0.76 * release;
    const turn = new Q()
      .setFromAxisAngle(up, -0.43 * reach)
      .multiply(new Q().setFromAxisAngle(across, -0.34 + 1.59 * reach + 0.18 * lifted));
    const cup = new V(0, support(turn), 0);
    const wrist = bone('WristL'),
      paw = bone('PawL');
    const carry = meet.center
      .clone()
      .add(
        new V(
          -0.167 * lifted - 0.017 * hit,
          -0.043 * hit + 0.207 * lifted - 0.088 * settle + rise * lifted,
          0.131 * lifted + 0.034 * hit,
        ),
      );
    if (dispatch) {
      // Ease into a short underhand pass. Sample its actual world-space
      // derivative at release for the rigid-body initial condition.
      const flick =
        t < 3.58 ? Math.tanh((t - 3.58) / 0.102) : ((t - 3.58) / 0.102) * Math.exp(-(t - 3.58) / 0.057);
      carry.lerp(
        new V(0.485 + 0.062 * flick, 1.104 - 0.018 * flick, 0.249 + 0.088 * flick),
        ease(t, 2.49, 3.43),
      );
      carry.lerp(new V(0.39, 0.83, 0.196), release);
    }
    // Dissipate the incoming velocity over the catch instead of freezing at contact.
    const age = Math.max(t - catchTime, 0);
    carry.addScaledVector(incoming, age * Math.exp(-age / 0.092));
    const reachTarget = carry.clone().sub(cup).sub(paw.position.clone().applyQuaternion(turn));
    const goal = new V(0.324, 0.766, 0.108).lerp(reachTarget, reach);
    if (t <= 3.58) goal.y -= 0.144 * Math.sin(Math.PI * reach);
    if (dispatch) goal.lerp(new V(0.31, 0.782, 0.153), ease(t, 3.59, 4.22));
    const miss = twoBone(bone('ShoulderL'), bone('ElbowL'), wrist, goal, new V(0.21, -1, -0.62));
    orient(wrist, turn);

    if (dispatch) {
      root.rotation.y = 0.966 * pivot;
      root.position.set(0.28 * stride, -0, -0.04 * stride);
      root.updateMatrixWorld(true);
      drift = 0;
      for (const [i, s] of ['R', 'L'].entries()) {
        const w = i ? ease(t, 2.08, 2.72) : ease(t, 2.66, 3.27);
        const goal = foot[i].clone().lerp(i ? new V(0.4, 0.136, -0.197) : new V(0.152, 0.136, 0.101), w);
        goal.y += 0.096 * Math.sin(Math.PI * w);
        const direction = new Q().setFromAxisAngle(up, (i ? 1.068 : 0.72) * w);
        const ankle = bone('Ankle' + s);
        drift = Math.max(
          drift,
          twoBone(
            bone('Hip' + s),
            bone('Knee' + s),
            ankle,
            goal,
            new V(i ? 0.2 : -0.2, 0, 1).applyQuaternion(direction),
          ),
        );
        orient(ankle, direction);
      }
    }
    const contact = positionOf(paw).add(cup);
    const { center, spin } = ballistic(t);
    if (t >= catchTime) {
      center.copy(contact);
      spin.premultiply(new Q().setFromAxisAngle(up, 0.55 * (1 - Math.exp(-11 * (t - catchTime)))));
    }
    let blink = Math.max(
      ...[0.62, 1.318, 2.53, 3.24].map(
        (start) => ease(t, start - 0.051, start) - ease(t, start, start + 0.091),
      ),
    );
    let smile = ease(t, 1.62, 2.18) * 0.35 + ease(t, 2.65, 3.22) * 0.65;
    // Shift attention before the head follows. The second mark is the
    // bell's owner in world space. Briefly hold the gaze through contact.
    const target = center.clone().lerp(new V(-0.72, 1.72, 2.34), ease(t, 2.365, 2.491));
    let alert =
      0.88 * (ease(t, 0.044, 0.23) - ease(t, 0.49, 0.8)) +
      0.61 * (ease(t, 2.31, 2.53) - ease(t, 2.85, 3.3));
    const squint =
      0.061 + 0.16 * hit + 0.105 * smile + 0.13 * (ease(t, 1.84, 2.1) - ease(t, 2.21, 2.43));
    let jaw =
      0.56 * (ease(t, 0.19, 0.47) - ease(t, 0.74, 1.05)) +
      0.33 * (ease(t, 1.12, 1.43) - ease(t, 1.61, 1.94)) +
      0.79 * (ease(t, 2.59, 2.91) - ease(t, 3.06, 3.39));
    if (dispatch) {
      const shock = ease(t, 5.65, 6.1) - ease(t, 6.4, 7.27);
      alert += shock;
      jaw += 0.71 * shock;
      smile *= 1 - shock;
      blink = Math.max(blink, ease(t, 6.36, 6.44) - ease(t, 6.44, 6.56));
      target
        .copy(center)
        .lerp(new V(2.41, 0.91, -0.3), ease(t, 2.06, 2.38))
        .lerp(new V(1.8, 1.49, 2.4), ease(t, 6.29, 6.57));
    }
    const breath = Math.sin(t * 4.1) + 0.4 * Math.sin(t * 9.5);
    root.updateMatrixWorld(true);
    return {
      center,
      spin,
      drift,
      contact,
      miss,
      blink,
      smile,
      target,
      alert,
      squint,
      breath,
      jaw,
      ear: ear(t),
      sway: sway(t),
      lag: lag(t),
    };
  };
}
