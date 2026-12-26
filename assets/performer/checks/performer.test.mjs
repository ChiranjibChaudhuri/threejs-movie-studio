import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readRig, inspect } from './express.mjs';
import { expressions, brush } from '../src/shared/coat.js';
import { performanceRig, ballistic, radius, catchTime, impacts } from '../src/shared/fern.js';
import { positionOf } from '../src/shared/kinematics.js';

test('a single rebound, continuous grasp and planted feet throughout the performance', async () => {
  const { result } = await inspect({ shot: { frames: 210 } }, { fps: 60 });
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
    ];
  }
  const a = read(1.32);
  assert.ok(a[0].blink > 0.95);
  read(2.32);
  read(0.09);
  assert.deepEqual(read(1.32), a);
  assert.ok(rig.getObjectByName('Guard hair').geometry.attributes.position.count > 1000);
});
