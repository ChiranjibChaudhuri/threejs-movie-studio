import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readRig, inspect } from './express.mjs';
import { expressions, brush } from '../src/shared/coat.js';
import { performanceRig, ballistic, radius, catchTime, impacts } from '../src/shared/fern.js';
import { inspect as dispatch } from './dispatch.mjs';
import { simulate } from '../src/shared/physics.js';
import { filmTime, storyTime } from '../src/shared/sorter.js';
import { validateDynamics } from '../src/shared/dynamics.js';
import { positionOf } from '../src/shared/kinematics.js';

test('release, pivot, paddle, markers and parcel contacts survive retiming', async () => {
  const { result } = await dispatch({ shot: { frames: 226 } }, { fps: 24 });
  assert.equal(result.moments.length, 10);
  assert.ok(result.fallen >= 4 && result.plant < 0.0001 && result.speedError < 0.05);
  for (const t of [0, 3.58, 4.12, 4.51, 5.22, 6.3, 8])
    assert.ok(Math.abs(storyTime(filmTime(t)) - t) < 1e-8);
});
test('rig colliders intercept a free launch and changing restitution changes the result', async () => {
  const run = async (bounce) =>
    (await inspect({ shot: { frames: 36, physics: { mode: 'free', bounce } } }, { fps: 24 })).result
      .contacts;
  const contacts = await run(0.803);
  assert.ok(contacts.some((e) => [e.a, e.b].includes('palm')));
  assert.ok(!(await run(0.35)).some((e) => [e.a, e.b].includes('palm')));
  assert.throws(() => validateDynamics({ mode: 'catch', speed: 2 }));
  assert.throws(() => validateDynamics({ mode: 'free', gravity: -1 }));
});
test('arbitrary seeks interpolate rotation separately from position and repeat exactly', async () => {
  const run = () =>
    simulate({ seconds: 0.5, hz: 120 }, ({ R, add }) => {
      add(
        'coin',
        R.RigidBodyDesc.dynamic().setTranslation(1, 2, 3).setAngvel({ x: 0, y: 0, z: 3 }),
        R.ColliderDesc.ball(0.1),
      );
    });
  const a = await run(),
    b = await run();
  assert.deepEqual(a.sample('coin', 0).quaternion.toArray(), [0, 0, 0, 1]);
  const late = a.sample('coin', 0.413);
  assert.ok(late.position.y < 1.3 && late.quaternion.z > 0.5);
  assert.deepEqual(a.sample('coin', 0.01), b.sample('coin', 0.01));
  assert.deepEqual(a.sample('coin', 0.413), late);
  assert.deepEqual(a.sample('coin', 0.413), b.sample('coin', 0.413));
});
test('a single rebound, continuous grasp and planted feet throughout the performance', async () => {
  const { result } = await inspect({ shot: { frames: 210 } }, { fps: 60 });
  const { surface } = result;
  assert.ok(surface.gripGap < 0.0001 && surface.penetration < 0.0001 && surface.soleDrift < 0.0001);
  assert.ok(surface.speedDegSec < 250 && surface.stretch < 2.1 && surface.edges > 10000);
  assert.equal(impacts.length, 1);
  assert.ok(ballistic(impacts[0] - 0.005).center.y < radius + 0.02);
  assert.ok(ballistic(impacts[0] + 0.04).center.y > radius + 0.1);
  assert.ok(result.contactError < 0.0001 && result.footDrift < 0.0001 && result.gripError < 0.0001);
  const rig = await readRig(),
    act = performanceRig(rig);
  assert.ok(act(catchTime - 1e-4).center.distanceTo(act(catchTime + 1e-4).center) < 0.001);
});
test('rig, fur, eyelids and tail return to the same pose after scrubbing', async () => {
  const rig = await readRig(),
    face = expressions(rig),
    tail = brush(rig),
    act = performanceRig(rig);
  const body = rig.getObjectByName('Performer');
  assert.equal(body.skeleton.bones.length, 21);
  const w = body.geometry.attributes.skinWeight;
  for (let i = 0; i < w.count; i++)
    assert.ok(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 1e-5);
  function read(t) {
    const state = act(t);
    face(state);
    tail(state);
    return [
      state,
      ...body.skeleton.bones.map((b) => positionOf(b).toArray()),
      body.morphTargetInfluences.slice(),
      rig.getObjectByName('EyeL').userData.gaze.slice(),
      ...['Eyeball', 'Lids', 'Tail groom'].map((name) =>
        rig.getObjectByName(name).geometry.attributes.position.array.slice(54, 78),
      ),
    ];
  }
  const a = read(1.32);
  assert.ok(a[0].blink > 0.95);
  assert.ok(rig.getObjectByName('EyeR').userData.gaze[0] > rig.getObjectByName('EyeL').userData.gaze[0]);
  read(2.91);
  assert.ok(body.morphTargetInfluences[body.morphTargetDictionary.jaw] > 0.7);
  read(3.24);
  assert.equal(rig.getObjectByName('Eyeball').visible, false);
  read(2.32);
  assert.equal(rig.getObjectByName('Eyeball').visible, true);
  read(0.09);
  assert.deepEqual(read(1.32), a);
  assert.ok(rig.getObjectByName('Guard hair').geometry.attributes.position.count > 1000);
});
