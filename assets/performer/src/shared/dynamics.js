import { Vector3 as V, Quaternion as Q } from 'three';
import { simulate } from './physics.js';
import { radius } from './fern.js';

const yAxis = new V(0, 1, 0);
export function validateDynamics({ mode = 'catch', gravity = 9.81, bounce = 0.803, speed = 1 } = {}) {
  if (!['catch', 'free'].includes(mode)) throw Error('Choose catch or free physics');
  if (
    !Number.isFinite(gravity) ||
    gravity < 0.1 ||
    gravity > 30 ||
    !Number.isFinite(bounce) ||
    bounce < 0 ||
    bounce > 1 ||
    !Number.isFinite(speed) ||
    speed < 0.25 ||
    speed > 2.5
  )
    throw Error('Use gravity 0.1–30, bounce 0–1 and speed 0.25–2.5');
  if (mode === 'catch' && (gravity !== 9.81 || bounce !== 0.803 || speed !== 1))
    throw Error(
      'Use free mode to change the ballistic launch. The directed catch has a calibrated launch.',
    );
  return { mode, gravity, bounce, speed };
}

// Dynamic bell versus fixed platform and kinematic volumes on the real rig.
// The character drives these colliders, so impacts do not knock it over.
export async function freeBell(actor, act, settings, seconds) {
  const { gravity, bounce, speed } = validateDynamics(settings);
  const at = (name) => actor.getObjectByName(name).getWorldPosition(new V());
  const initial = act(0);
  return simulate({ seconds, gravity }, ({ R, add }) => {
    add(
      'bell',
      R.RigidBodyDesc.dynamic()
        .setTranslation(1.665, 1.59, 0.366)
        .setLinvel(-1.19 * speed, 0, -0.129 * speed)
        .setAngvel({ x: -1, y: 4, z: 4 })
        .setCcdEnabled(true),
      R.ColliderDesc.ball(radius).setMass(0.12).setRestitution(bounce).setFriction(0.07),
    );
    add(
      'platform',
      R.RigidBodyDesc.fixed().setTranslation(0, -0.12, 0),
      R.ColliderDesc.cuboid(12, 0.12, 12).setRestitution(bounce).setFriction(0.07),
    );
    const movers = [];
    function follow(name, collider, read) {
      const { p, q } = read(initial);
      const body = add(
        name,
        R.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, p.z).setRotation(q),
        collider.setRestitution(0.28).setFriction(0.49),
      );
      movers.push((state) => {
        const next = read(state);
        body.setNextKinematicTranslation(next.p);
        body.setNextKinematicRotation(next.q);
      });
    }
    function link(name, start, end, r) {
      const half = at(start).distanceTo(at(end)) * 0.5;
      follow(name, R.ColliderDesc.capsule(half, r), () => {
        const a = at(start),
          b = at(end);
        return { p: a.clone().lerp(b, 0.5), q: new Q().setFromUnitVectors(yAxis, b.sub(a).normalize()) };
      });
    }
    follow('palm', R.ColliderDesc.ball(0.047), (state) => ({
      p: state.contact.clone().addScaledVector(yAxis, -radius - 0.047),
      q: new Q(),
    }));
    follow('head', R.ColliderDesc.ball(0.169), () => ({
      p: actor.getObjectByName('Head').localToWorld(new V(0, 0.135, 0.019)),
      q: new Q(),
    }));
    link('coat', 'Hips', 'Chest', 0.151);
    for (const s of ['L', 'R']) {
      link('sleeve' + s, 'Shoulder' + s, 'Elbow' + s, 0.058);
      link('cuff' + s, 'Elbow' + s, 'Wrist' + s, 0.054);
      link('thigh' + s, 'Hip' + s, 'Knee' + s, 0.078);
      link('shin' + s, 'Knee' + s, 'Ankle' + s, 0.067);
      link('boot' + s, 'Ankle' + s, 'Toe' + s, 0.061);
    }
    return (time) => {
      const state = act(time);
      for (const move of movers) move(state);
    };
  });
}

export function applyBell(track, state, time) {
  const { position, quaternion } = track.sample('bell', time);
  state.center.copy(position);
  state.spin.copy(quaternion);
  state.target.copy(position);
  return state;
}
