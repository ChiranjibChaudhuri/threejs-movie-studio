import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as T from 'three';
import { timeline } from './src/timeline.js';
import { footTrack, motionTrack, fitPelvis, solveLimb } from './src/shared/human-motion.js';
import { smoothProfile, meshStats, segments } from './src/shared/human-detail.js';
import { plantedMotion } from './src/shared/planted-motion.js';
import { clipSequencer } from './src/shared/clips.js';
import { bodyTrack } from './src/shared/direction.js';

const near = (a, b, e = 1e-7) => assert.ok(Math.abs(a - b) < e, a + ' != ' + b);
const V = (...args) => new T.Vector3(...args);

test('film human settings propagate to each cut with independent overrides', () => {
  const film = {
    seed: 1,
    width: 320,
    height: 180,
    fps: 24,
    human: { detail: 'high', motion: 'natural' },
    shots: [
      { id: 'A', stage: 'duel', frames: 6 },
      { id: 'B', stage: 'duel', frames: 5, human: { detail: 'draft' } },
    ],
  };
  const { cuts } = timeline(film);
  assert.deepEqual(cuts[0].shot.human, film.human);
  assert.deepEqual(cuts[1].shot.human, { detail: 'draft', motion: 'natural' });
  assert.equal(film.shots[0].human, undefined);
  for (const human of [true, null, { detail: 'huge' }, { motion: 'real' }, { detial: 'high' }])
    assert.throws(() => timeline({ ...film, human }), /human/);
});

test('non-uniform keys retain speed, respect extrema, hold contacts and seek backwards', () => {
  const curve = motionTrack([
    [0, 0],
    [1, 2],
    [4, 3],
    [6, 3],
    [7, -1],
  ]);
  const left = (curve(1)[0] - curve(0.99999)[0]) * 1e5;
  assert.ok(left > 0.1);
  near(left, (curve(1.00001)[0] - curve(1)[0]) * 1e5, 0.001);
  for (let i = 0; i <= 700; i++) {
    const t = i / 100,
      v = curve(t)[0];
    assert.ok(v >= -1 && v <= 3);
    if (t >= 4 && t <= 6) near(v, 3);
  }
  assert.deepEqual(curve(1), [2]);
  assert.throws(() =>
    motionTrack([
      [0, 1],
      [0, 2],
    ]),
  );
  assert.throws(() => curve(NaN));
  const body = bodyTrack(
    [
      [0, 0, 0, 0, 0],
      [1, 1, 0, 0, 0],
      [2, 2, 0, 0, 0],
    ],
    {},
    'natural',
  );
  assert.ok(body(1.01)[0] - body(0.99)[0] > 0.018);
});

test('floor, heel clearing and reach limits survive arbitrary samples', () => {
  const rows = [
    [0, 1, 0, 0, 0],
    [2, 1, 0, 0, 0],
    [4, 1, 0, 0, 0.32],
    [6, 1, 0, 0, 0.32],
  ];
  const boot = footTrack(rows);
  assert.ok(boot(3)[1] > 0.05);
  near(footTrack(rows, { slide: true })(3)[1], 0);
  for (const t of [0, 1, 2, 4, 5, 6]) near(boot(t)[1], 0);
  const ankle = V(0.36, 0, 0),
    origin = V(0, 1, 0);
  const fitted = fitPelvis(origin, [{ offset: V(), ankle }], 0.9);
  near(fitted.distanceTo(ankle), 0.9);
  near(origin.y, 1);
  for (const point of [V(), V(0, -0.5, 0), V(0, 2, 0)]) {
    const { joint, end, residual } = solveLimb(V(), point, V(0, 1, 0), 0.48, 0.42);
    near(joint.length(), 0.48);
    near(joint.distanceTo(end), 0.42);
    near(end.distanceTo(point), residual);
  }
});

test('a repeated clip keeps independent offsets and weights on overlap', () => {
  const root = new T.Group();
  root.name = 'Hero';
  const clip = new T.AnimationClip('Step', 1, [
    new T.NumberKeyframeTrack('Hero.position[x]', [0, 1], [0, 1]),
  ]);
  const seq = clipSequencer(
    root,
    [clip],
    [
      { name: 'Step', start: 0, end: 1, loop: 'once', fadeOut: 0.5 },
      { name: 'Step', start: 0.5, end: 1.5, loop: 'once', fadeIn: 0.5 },
    ],
  );
  for (const [t, x] of [
    [0.25, 0.25],
    [0.75, 0.5],
    [1.25, 0.75],
    [0.25, 0.25],
    [0.75, 0.5],
  ]) {
    seq.pose(t);
    near(root.position.x, x);
  }
  seq.dispose();
});

test('plant correction follows animated root, preserves orientation and restores base rotations', () => {
  const root = new T.Group(),
    hip = new T.Bone(),
    knee = new T.Bone(),
    ankle = new T.Bone();
  root.add(hip);
  hip.add(knee);
  knee.add(ankle);
  hip.position.y = 0.8;
  knee.position.set(0, -0.4, 0.22);
  ankle.position.set(0, -0.4, -0.22);
  const solve = plantedMotion(
    (t) => {
      root.position.x = t * 0.2;
      root.rotation.y = 0.25 * t;
    },
    [{ hip, knee, ankle, contacts: [{ start: 0, end: 1, blend: 0.1 }] }],
  );
  for (const t of [0.5, 1, 3, 0.75, 0, 0.8]) {
    const [r] = solve.pose(t);
    if (t <= 1) {
      near(r.weight, 1);
      near(r.miss, 0);
      near(ankle.getWorldPosition(V()).length(), 0);
      near(ankle.getWorldQuaternion(new T.Quaternion()).angleTo(new T.Quaternion()), 0);
    } else near(ankle.getWorldPosition(V()).x, 0.6);
  }
  solve.restore();
  near(knee.quaternion.angleTo(new T.Quaternion()), 0);
  assert.throws(
    () =>
      plantedMotion(() => {}, [
        {
          hip,
          knee,
          ankle,
          contacts: [
            { start: 1, end: 2 },
            { start: 1.9, end: 3 },
          ],
        },
      ]),
    /overlap/,
  );
});

test('curved profiles keep seams and knots, and high density adds triangles', () => {
  const rings = smoothProfile(
    [
      [0, 1, 0.8],
      [0.2, 1.2, 1, 0.1],
      [1, 0.1, 0.1],
    ],
    3,
  );
  assert.equal(rings.length, 7);
  near(rings[3][1], 1.2);
  assert.ok(rings.flat().every(Number.isFinite));
  assert.ok(segments('high', 20) > segments('standard', 20));
  assert.throws(() => segments('other', 20));
});

test(
  'duel at half frames stays planted and avoids limb flips across every cut',
  { skip: !existsSync('checks/duel.mjs') },
  async () => {
    const { inspect } = await import('./checks/duel.mjs');
    const sample = (detail) =>
      inspect({ shot: { human: { detail }, frames: 432 }, start: 0 }, { fps: 24 });
    const { result, events } = sample('high');
    assert.deepEqual(events, []);
    assert.ok(result.plantSamples > 1000);
    assert.ok(result.maxTurnDeg < 30);
    const standard = sample('standard').result;
    for (let i = 0; i < 2; i++) assert.ok(result.triangles[i] > standard.triangles[i] * 3);
    const { sentinel } = await import('./src/shared/sentinel.js');
    const { perform } = await import('./src/shared/performance-ice.js');
    const actor = sentinel(new T.Scene(), false, { detail: 'draft' });
    assert.ok(meshStats(actor.root).triangles < standard.triangles[0]);
    const at = (t) => actor.pose(perform(t, false), t);
    const before = at(117.5);
    at(356);
    assert.deepEqual(at(117.5), before);
  },
);
