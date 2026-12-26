import test from 'node:test';
import * as T from 'three';
import { measure, opening, framing, motion, rolling, separation, texels } from './src/measure.js';
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' differs from ' + b);

test('posed size, screen coverage, clearance and local sockets', () => {
  const root = new T.Group(),
    prop = new T.Mesh(new T.BoxGeometry(1, 2, 1));
  prop.position.y = 1;
  root.add(prop);
  root.position.z = -3;
  const hidden = new T.Mesh(new T.BoxGeometry(10, 10, 10));
  hidden.visible = false;
  root.add(hidden);
  const cam = new T.OrthographicCamera(-2, 2, 3, -1, 0.1, 10);
  const b = measure(T, root, { camera: cam });
  assert.deepEqual(b.size, [1, 2, 1]);
  near(b.screen.left, 0.375);
  near(b.screen.top, 0.25);
  near(opening(b, 0, 2.4).headroom, 0.4);
  near(opening(b, 0, 1.8).headroom, -0.2);
  near(separation(T, { node: prop, local: [0, -1, 0] }, { node: root }), 0);
  const r = framing(b.screen, {
    margin: 0.3,
    protectedRects: [{ left: 0.5, right: 1, top: 0, bottom: 1 }],
  });
  assert.deepEqual(r.outside, ['top', 'bottom']);
  near(r.overlaps[0].area, 0.0625);
  root.position.z = 0;
  assert.ok(measure(T, root, { camera: cam }).nearClipped);
  assert.throws(() => measure(T, root, { include: () => false }));
});
test('transformed instances and a static map with repeated or collapsed UVs', () => {
  const g = new T.PlaneGeometry(2, 2);
  const crowd = new T.InstancedMesh(g, new T.MeshBasicMaterial(), 2);
  crowd.setMatrixAt(1, new T.Matrix4().makeTranslation(4, 0, 0));
  near(measure(T, crowd).size[0], 6);
  const mesh = new T.Mesh(g),
    map = new T.Texture({ width: 512, height: 512 });
  near(texels(T, mesh, map).median, 256);
  mesh.scale.setScalar(2);
  near(texels(T, mesh, map).median, 128);
  map.repeat.set(2, 2);
  near(texels(T, mesh, map).median, 256);
  map.repeat.x = 0;
  assert.equal(texels(T, mesh, map).collapsedUV, 2);
  assert.throws(() => texels(T, mesh));
});
test('ballistic acceleration with explicit units, forward slip and sideways skating', () => {
  const samples = [0, 0.1, 0.2, 0.3].map((t) => ({ t, d: (4 * t - 4.905 * t * t) * 100 }));
  for (const row of motion(samples, { metersPerUnit: 0.01 }).slice(1)) near(row.acceleration, -9.81);
  const track = [0, 1, 2].map((t) => ({ t, x: 0, z: t, angle: 2 * t, yaw: 0 }));
  near(rolling(track, 0.5)[1].slipMeters, 0);
  track[2].x = 1;
  track[2].angle = 2;
  const row = rolling(track, 0.5, 0.25)[1];
  near(row.lateralMeters, 0.25);
  near(row.slipMeters, 0.25);
  assert.throws(() => motion(samples.reverse()));
  assert.throws(() => rolling(track, 0));
});
import { visemes } from './src/shared/visemes.js';
import assert from 'node:assert/strict';
import { timeline, timing, subtitles } from './src/timeline.js';
import { pose, seeded } from './src/shared/motion.js';
const a = { stage: 'x', id: 'A', frames: 25 },
  b = { ...a, id: 'B', offset: 25 };
const film = {
  fps: 24,
  width: 640,
  height: 360,
  seed: 7,
  shots: [a, b],
  captions: [{ shot: 'A', frame: 23, frames: 4, text: 'over cut' }],
  audio: [{ shot: 'B', frame: 3, file: 'audio/line.wav' }],
};
test('shot timing and anchored cues follow an edit', () => {
  const t = timeline(film);
  assert.equal(t.frames, 50);
  assert.equal(t.cuts[0].end, t.cuts[1].start);
  assert.equal(t.tracks[0].start, 28);
  assert.equal(timeline({ ...film, shots: [{ ...a, frames: 27 }, b] }).tracks[0].start, 30);
  assert.equal(timing(b, 0, 24).time, 25 / 24);
  assert.equal(timing(b, 24, 24).u, 1);
  assert.throws(() => timing(b, 25, 24));
  assert.equal(subtitles(t.subs, 24, 25, 50), '1\n00:00:00,000 --> 00:00:00,083\nover cut\n');
});
test('reject unusable timelines', () => {
  for (const changes of [
    { shots: [a, a] },
    { height: 451 },
    { fps: 0 },
    { shots: [b] },
    { audio: [{ file: '../file.wav' }] },
  ])
    assert.throws(() => timeline({ ...film, ...changes }));
});
test('absolute-time pose sampling and seeded layouts repeat', () => {
  const keys = [
    [0, 0, 1],
    [2, 2, 3],
  ];
  assert.deepEqual(pose(keys, 3), [2, 3]);
  assert.deepEqual(pose(keys, 1), [1, 2]);
  assert.deepEqual(pose(keys, -1), [0, 1]);
  const r1 = seeded(5),
    r2 = seeded(5);
  for (let i = 0; i < 20; i++) assert.equal(r1(), r2());
});
test('speech seeks, blends, closes and returns to rest between cues', () => {
  const keys = [
    { start: 0.1, end: 0.3, value: 'D' },
    { start: 0.3, end: 0.4, value: 'A' },
    { start: 0.8, end: 1, value: 'F' },
  ];
  const at = visemes(keys);
  assert.ok(at(0.89)[1] > 0.9);
  assert.equal(at(0.3)[0], 0);
  assert.ok(at(0.29)[0] < at(0.2)[0] && at(0.29)[0] > 0);
  for (const t of [-1, 0, 0.51, 1]) assert.deepEqual(at(t), [0, 0, 0, 0, 0]);
  assert.throws(() => visemes(keys.reverse()));
});
