import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as T from 'three';
import { anatomicalLimb } from './src/shared/anatomy.js';
import { motionCapture } from './src/shared/mocap.js';
import { compileScript, scriptPrompt } from './scripter.mjs';
import { timeline } from './src/timeline.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, a + ' != ' + b);

test('a skinned joint deforms and undoes its flex without stretching the anchors', () => {
  const parent = new T.Group(),
    a = new T.Group(),
    b = new T.Group();
  const { mesh, update } = anatomicalLimb(parent, [a, b], new T.MeshStandardMaterial(), {
    upper: 0.4,
    lower: 0.4,
    profile: [
      [0, 0.04, 0.04],
      [0.2, 0.08, 0.08],
      [0.4, 0.05, 0.05],
      [0.8, 0.03, 0.03],
    ],
  });
  assert.ok(mesh.isSkinnedMesh);
  const g = mesh.geometry,
    w = g.attributes.skinWeight;
  for (let i = 0; i < w.count; i++) near(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i), 1);
  const sample = (angle) => {
    b.position.y = -0.4;
    b.rotation.z = angle;
    update();
    parent.updateMatrixWorld(true);
    const end = mesh.getVertexPosition(w.count - 1, new T.Vector3());
    assert.ok(end.toArray().every(Number.isFinite));
    return end;
  };
  const straight = sample(0);
  near(straight.y, -0.8);
  const bent = sample(Math.PI / 2);
  near(bent.x, 0.4);
  near(bent.y, -0.37);
  assert.ok(mesh.morphTargetInfluences[0] > 0.5);
  near(sample(0).distanceTo(straight), 0);
});

const film = {
  title: 'Exercise',
  width: 320,
  height: 180,
  fps: 24,
  seed: 4,
  shots: [
    { stage: 'scene', id: 'A', frames: 12 },
    { stage: 'scene', id: 'B', frames: 9, transition: { type: 'dissolve', frames: 3 } },
  ],
};
const row = {
  cast: ['M'],
  acting: 'Glance left.',
  camera: 'Follow the cup.',
  in: 'hold',
  out: 'hold',
  beat: 'Mae reaches for the cup.',
  events: [{ kind: 'contact', actor: 'M', frame: 3, cue: 'Fingers catch the handle.' }],
};
const book = {
  title: 'Test',
  premise: 'One cup left.',
  locks: ['Yellow sleeve'],
  assumptions: [],
  cast: [{ name: 'Mae', id: 'M', look: 'A yellow shirt.', intent: 'Wants to drink.' }],
  shots: [
    { ...row, id: 'A', frames: 12 },
    { ...row, id: 'B', frames: 9 },
  ],
};
test('scripter preserves transitions, technical settings and absolute event frames', () => {
  const result = compileScript(book, film);
  assert.deepEqual(
    result.review.events.map((e) => e.frame),
    [3, 12],
  );
  assert.equal(result.film.shots[1].transition.frames, 3);
  assert.equal(film.shots[0].beat, undefined);
  assert.match(result.markdown, /F12 · contact · Mae/);
  assert.match(scriptPrompt('A pause', film), /B \| 9 \| 9/);
  assert.doesNotMatch(scriptPrompt('A pause'), /## Locked shot table/);
  for (const patch of [
    { id: 'Y' },
    { in: 'teleport' },
    { cast: ['Ghost'] },
    { frames: 17 },
    { events: [{ kind: 'sound', frame: 9, cue: 'Wind' }] },
    { events: [{ kind: 'contact', frame: 1, cue: 'Click' }] },
  ]) {
    const s = structuredClone(book);
    Object.assign(s.shots[1], patch);
    assert.throws(() => compileScript(s, film));
  }
});
test('capture and outfit choices are constrained to local media and supported costumes', () => {
  for (const human of [
    { costume: 'mail' },
    { capture: '../other.bvh' },
    { capture: 'https://example.org/x.bvh' },
    { capture: 'media/bad.glb' },
  ])
    assert.throws(() => timeline({ ...film, human }), /human/);
  assert.throws(() => motionCapture('no motion here'), /BVH/);
});
const duel = existsSync('src/shared/boxing.js');
test(
  'real boxing data blends repeatably and preserves the contact frames',
  { skip: !duel },
  async () => {
    const { perform } = await import('./src/shared/performance-ice.js');
    const { boxingPerformance } = await import('./src/shared/boxing.js');
    const track = motionCapture(readFileSync('media/boxing.bvh', 'utf8'));
    const f = boxingPerformance(track);
    near(track.fps, 60);
    const sampled = f(30, false);
    assert.notDeepEqual(sampled, perform(30, false));
    for (const [frame, dark] of [
      [58, true],
      [78, false],
      [95, true],
      [125, false],
      [229, false],
      [356, false],
    ]) {
      assert.deepEqual(f(frame, dark), perform(frame, dark));
    }
    assert.deepEqual(f(30, false), sampled);
    const tail = track.sample(999, ['LeftHand']);
    track.sample(0, ['LeftHand']);
    assert.deepEqual(track.sample(999, ['LeftHand']), tail);
    assert.throws(() => track.sample(0.5, ['unknown']), /missing joint/);
    const { sentinel } = await import('./src/shared/sentinel.js');
    const fighter = sentinel(new T.Scene(), true, { detail: 'draft', costume: 'martial' });
    let last;
    for (let frame = 40; frame <= 54; frame += 0.5) {
      fighter.pose(f(frame, true), frame);
      const joints = fighter.root.children
        .filter((o) => o.isGroup)
        .map((o) => o.quaternion.clone());
      if (last) {
        const turn = Math.max(...joints.map((q, i) => T.MathUtils.radToDeg(q.angleTo(last[i]))));
        assert.ok(turn < 25, 'Opening jab turns ' + turn + ' degrees at F' + frame);
      }
      last = joints;
    }
    track.dispose();
  },
);
test(
  'the example screenplay matches every physical impact in the stage',
  { skip: !duel },
  async () => {
    const { clash } = await import('./src/shared/ice.js');
    const script = JSON.parse(readFileSync('screenplay.json', 'utf8'));
    let frame = 0;
    const timing = script.shots.flatMap((s) => {
      const times = s.events.filter((e) => e.kind === 'contact').map((e) => frame + e.frame);
      frame += s.frames;
      return times;
    });
    assert.deepEqual(
      timing,
      clash.map((row) => row[0]),
    );
  },
);
