import { Vector3 as V, Quaternion as Q } from 'three';
import { simulate } from './physics.js';
import { performanceRig, radius } from './fern.js';

export const releaseTime = 3.58,
  runTime = 8,
  railZ = -0.297;
// Slow the projected film during the impact without changing the integrator.
export function storyTime(seconds) {
  return seconds < 4.12 ? seconds : seconds < 6.62 ? 4.12 + (seconds - 4.12) * 0.44 : seconds - 1.4;
}
export function filmTime(t) {
  return t < 4.12 ? t : t < 5.22 ? 4.12 + (t - 4.12) / 0.44 : t + 1.4;
}
export async function sorter(actor) {
  const act = performanceRig(actor, { dispatch: true });
  const dt = 0.001;
  const velocity = act(releaseTime + dt)
    .center.sub(act(releaseTime - dt).center)
    .multiplyScalar(0.5 / dt);
  const release = act(releaseTime);
  const parts = [];
  const track = await simulate({ seconds: runTime - releaseTime }, ({ R, world, add }) => {
    world.numSolverIterations = 10;
    const { x, y, z } = release.center;
    add(
      'bell',
      R.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setRotation(release.spin)
        .setLinvel(...velocity.toArray())
        .setAngvel({ x: 0, y: 1, z: -6 })
        .setCcdEnabled(true),
      R.ColliderDesc.ball(radius).setMass(0.12).setFriction(0.47).setRestitution(0.14),
    );
    function bar(name, kind, size, centre, angle = 0, mass = 0) {
      const q = new Q().setFromAxisAngle(new V(0, 0, 1), angle);
      const body = mass ? R.RigidBodyDesc.dynamic().setCcdEnabled(true) : R.RigidBodyDesc.fixed();
      const shape = R.ColliderDesc.cuboid(...size.map((v) => v / 2))
        .setFriction(kind === 'parcel' ? 0.42 : 0.36)
        .setRestitution(0.065);
      if (mass) shape.setMass(mass);
      parts.push({ name, kind, size, centre, q, mass });
      return add(name, body.setTranslation(...centre).setRotation(q), shape);
    }
    bar('floor', 'invisible', [30, 0.12, 12], [0, -0.06, 0]);
    const deck = bar('deck', 'deck', [1.956, 0.086, 0.65], [2.371, 0.457, railZ]);
    const angle = -0.281,
      length = 0.91,
      xm = 1.263,
      ym = 0.788;
    bar('chute', 'wood', [length, 0.044, 0.28], [xm, ym, railZ], angle);
    for (const side of [-1, 1])
      bar(
        'rail' + side,
        'rail',
        [length, 0.076, 0.019],
        [xm + 0.012, ym + 0.036, railZ + side * 0.145],
        angle,
      );
    const vane = bar('paddle', 'paddle', [0.042, 0.42, 0.29], [1.815, 0.733, railZ], 0, 0.065);
    const hinge = R.JointData.revolute(
      { x: 1.815 - 2.371, y: 0.101, z: 0 },
      { x: 0, y: -0.175, z: 0 },
      { x: 0, y: 0, z: 1 },
    );
    world.createImpulseJoint(hinge, deck, vane, true).setLimits(-Math.PI / 2, 0);
    for (let i = 0; i < 7; i++)
      bar('tag' + i, 'tag', [0.054, 0.335, 0.245], [2.016 + 0.153 * i, 0.669, railZ], 0, 0.056);
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 3; i++) {
        bar(
          'parcel' + j + i,
          'parcel',
          [0.167, 0.14, 0.205],
          [3.14 + 0.192 * j, 0.571 + i * 0.142, railZ + 0.015 * (i % 2)],
          0,
          0.019,
        );
      }
  });
  const motion = (time, body) => {
    const state = act(time);
    if (time >= releaseTime) {
      const t = time - releaseTime;
      track.sample('bell', t, state.center, state.spin);
      if (time < 6.3)
        state.target
          .copy(state.center)
          .lerp(new V(3.2, 0.84, railZ), Math.min(1, Math.max(0, (time - 4.1) * 2)));
    }
    if (body)
      for (const p of parts)
        if (p.mass)
          track.sample(
            p.name,
            Math.max(0, time - releaseTime),
            body.get(p.name).position,
            body.get(p.name).quaternion,
          );
    return state;
  };
  return { track, parts, motion, velocity, release };
}
