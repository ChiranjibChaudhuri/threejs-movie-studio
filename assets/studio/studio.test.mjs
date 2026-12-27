import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateShot, exposureSamples, bodyTrack } from './src/shared/direction.js';
import { faceTrack, bindFace } from './src/shared/performance.js';
import { shiftLens } from './src/shared/cinema.js';
import { publishBoards } from './boards.mjs';
import { timeline } from './src/timeline.js';
import { preflight } from './quality.mjs';
import { skeletonCheck } from './src/measure.js';
import { traceCheckpoint, sequenceFilters } from './checkpoint.mjs';
import { traceBounds } from './src/shared/trace-bounds.js';
import { traceGrid } from './grid.mjs';
import { twoBone, positionOf } from './src/shared/kinematics.js';
import { thermalReading, thermalMonitor } from './thermal.mjs';

test('procedural deformations refit one ray hierarchy per geometry and invalidate topology changes', () => {
  const scene = new T.Scene(),
    geo = new T.BoxGeometry(),
    bounds = traceBounds();
  scene.add(new T.Mesh(geo), new T.Mesh(geo));
  let refits = 0;
  geo.boundsTree = {
    refit() {
      refits++;
    },
  };
  bounds.remember(scene);
  bounds.refresh(scene);
  assert.equal(refits, 0);
  geo.attributes.position.setX(0, 4);
  geo.attributes.position.needsUpdate = true;
  bounds.refresh(scene);
  bounds.remember(scene);
  assert.equal(refits, 1);
  assert.equal(geo.boundingBox.max.x, 4);
  bounds.refresh(scene);
  assert.equal(refits, 1);
  geo.index.needsUpdate = true;
  bounds.refresh(scene);
  assert.equal(geo.boundsTree, null);
});
test('only actual driver slowdown paces frames, with one pause per active reading', async () => {
  assert.equal(thermalReading('87, Not Active, Not Active').throttled, false);
  assert.equal(thermalReading('87, N/A, N/A').throttled, null);
  assert.equal(thermalReading('87, Active, Not Active\n60, Not Active, Not Active'), null);
  const delays = [];
  const monitor = thermalMonitor(
    async () => thermalReading('88, Active, Not Active'),
    async (ms) => delays.push(ms),
    () => {},
  );
  try {
    await monitor.snapshot();
    await monitor.beforeFrame();
    await monitor.beforeFrame();
    assert.deepEqual(delays, [1500]);
    assert.equal((await monitor.snapshot()).throttledSamples, 1);
  } finally {
    monitor.close();
  }
});
import { gpuPolicy, verifyGpu, webglIdentity, webgpuIdentity } from './src/shared/gpu.js';
import { selectGpu, selectEncoder } from './gpu.mjs';

test('automatic NVIDIA selection checks actual render devices and blocks silent fallback', () => {
  const policy = gpuPolicy('auto', true);
  assert.ok(policy.args.includes('--force-high-performance-gpu'));
  assert.equal(policy.powerPreference, 'high-performance');
  assert.equal(gpuPolicy('nvidia').requireNvidia, true);
  const integrated = webgpuIdentity({ vendor: 'intel' });
  assert.throws(() => verifyGpu(integrated, policy), /NVIDIA required/);
  assert.throws(
    () => verifyGpu(webgpuIdentity({ vendor: 'nvidia', isFallbackAdapter: true }), policy),
    /required/,
  );
  assert.throws(() => verifyGpu(webgpuIdentity({}), policy), /required/);
  assert.equal(verifyGpu(integrated, gpuPolicy('default', true)), integrated);
  assert.equal(verifyGpu(integrated, gpuPolicy('auto', false)), integrated);
  const identity = webglIdentity({
    getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 4 }),
    getParameter: (k) => (k === 4 ? 'ANGLE (NVIDIA, RTX A2000)' : 'WebKit'),
  });
  assert.equal(verifyGpu(identity, policy).vendor, 'nvidia');
  assert.equal(selectEncoder('x264', identity)[1], 'libx264');
});
test('software sessions use independent flags and the portable codec', () => {
  const policy = selectGpu({ software: true });
  assert.equal(policy.requireNvidia, false);
  assert.ok(!policy.args.includes('--force-high-performance-gpu'));
  assert.throws(() => selectGpu({ software: true, gpu: 'nvidia' }), /Conflicting/);
  assert.throws(() => selectGpu({ gpu: 'other' }), /--gpu/);
  const cpu = webglIdentity({ getExtension: () => null, getParameter: () => 'ANGLE (SwiftShader)' });
  assert.equal(verifyGpu(cpu, policy).vendor, 'software');
  assert.equal(selectEncoder('auto', cpu)[1], 'libx264');
  assert.throws(() => validateShot({ id: 'Test', lens: { skinRadius: -1 } }), /skinRadius/);
});

test('a rigid turn preserves bone lengths while a stretched socket is flagged', () => {
  const root = new T.Bone(),
    child = new T.Bone();
  child.name = 'chin';
  root.add(child);
  child.position.y = 0.1;
  const measure = skeletonCheck(T, root);
  root.rotation.x = 0.7;
  assert.ok(measure().maximum < 1e-6);
  child.position.y = 0.12;
  assert.ok(measure().maximum > 0.19);
  assert.equal(measure().bone, 'chin');
});

const shot = { id: 'A', stage: 'portrait', frames: 12, body: [[0, 0, 0, 0, 0]] };
test(
  'portrait reports a missed target and discontinuous cut at absolute frame numbers',
  {
    skip: !existsSync('checks/portrait.mjs'),
  },
  async () => {
    const takes = [
      { ...shot, frames: 3 },
      { ...shot, id: 'B', frames: 3, offset: 3, performance: { gaze: [[0, 1, 1]] } },
    ];
    const film = { shots: takes, width: 320, height: 180, fps: 24, seed: 0 };
    const report = await preflight(film, timeline(film).cuts);
    assert.equal(report.shots.B.limitedFrames, 3);
    assert.ok(
      report.events.some((e) => e.frame === 3 && e.title.startsWith('Performance discontinuity')),
    );
    assert.ok(report.events.some((e) => e.frame >= 3 && e.title.startsWith('Eye target')));
  },
);
test('a bad emotion, malformed body, gaze or exposure identifies the shot before browser launch', () => {
  for (const error of [
    { performance: { beats: [{ at: 0, mood: 'concerned' }] } },
    { body: [[0, 1, 2, 3]] },
    {
      body: [
        [1, 0, 0, 0, 0],
        [0, 0, 0, 0, 0],
      ],
    },
    { performance: { gaze: [[0, 1.2, 0]] } },
    { performance: { beats: [{ at: 0, set: { jawOpen: 2 } }] } },
    { performance: { speech: { cues: [], fade: Infinity } } },
    { lighting: { key: -1 } },
    { lighting: { hdr: '../light.hdr' } },
    { lens: { shutter: 270 } },
    { lens: { samples: 2.5 } },
  ])
    assert.throws(() => validateShot({ ...shot, ...error }), /A —/);
});
test('the film in this project compiles with its actual stage and local assets', async () => {
  const film = JSON.parse(readFileSync('film.json', 'utf8').replace(/^\uFEFF/, ''));
  const { cuts } = timeline(film);
  const report = await preflight(film, cuts, { study: true });
  assert.ok(Array.isArray(report.events));
});
test('posed breathing and linked cheek muscles remain deterministic on backward seeks', () => {
  const body = bodyTrack(shot.body, { amplitude: 0.012, period: 4 });
  assert.ok(body(1)[3] > 0.01);
  const keys = { beats: [{ at: 0, mood: 'joy' }], blinks: [0.5] };
  const pose = faceTrack({ ...keys, muscleMix: 0.6 });
  const first = pose(0);
  assert.ok(first.weights.cheekSquintLeft > faceTrack(keys)(0).weights.cheekSquintLeft);
  assert.equal(pose(0.5).weights.eyeSquintLeft, 0);
  assert.deepEqual(pose(0), first);
});
test('an absent or empty requested vowel cannot zero an existing jaw pose', () => {
  const sample = faceTrack({ speech: { cues: [{ start: 0, end: 1, value: 'D' }] } });
  for (const empty of [true, false]) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0], 3));
    g.morphTargetsRelative = true;
    g.morphAttributes.position = [new T.Float32BufferAttribute([0, 1, 0], 3)];
    const mesh = new T.Mesh(g);
    mesh.morphTargetDictionary = { jawOpen: 0 };
    mesh.morphTargetInfluences = [0.32];
    if (empty) {
      g.morphAttributes.position.push(new T.Float32BufferAttribute([0, 0, 0], 3));
      mesh.morphTargetDictionary.viseme_aa = 1;
      mesh.morphTargetInfluences.push(0);
    }
    const face = bindFace(mesh);
    assert.throws(() => face.apply(sample(0.1)), /viseme_aa.*components/);
    assert.equal(mesh.morphTargetInfluences[0], 0.32);
    face.apply(
      faceTrack({ speech: { mode: 'components', cues: [{ start: 0, end: 1, value: 'D' }] } })(0.3),
    );
    assert.equal(mesh.morphTargetInfluences[0], 0.44);
  }
});
test('off-axis aperture keeps focus fixed, changes the background and never crosses cuts', () => {
  const camera = new T.PerspectiveCamera(50, 1.7, 0.01, 100);
  for (const frame of [0, 6, 11]) {
    const rows = exposureSamples({
      shot: { ...shot, offset: 7, lens: { focus: 3, shutter: 180, samples: 5, aperture: 0.03 } },
      frame,
      fps: 24,
    });
    assert.equal(rows.length, 5);
    assert.ok(rows.every((r) => r.frame >= 0 && r.frame <= 11 && r.time === (r.frame + 7) / 24));
    assert.ok(Math.abs(rows.reduce((s, r) => s + r.dx, 0)) < 1e-8);
    const lens = camera.clone();
    shiftLens(lens, rows[0]);
    lens.updateMatrixWorld();
    for (const distance of [3, 8]) {
      const pt = new T.Vector3(0.1, 0.2, -distance);
      const change = pt.clone().project(camera).distanceTo(pt.project(lens));
      if (distance === 3) assert.ok(change < 1e-8);
      else assert.ok(change > 1e-4);
    }
  }
});
test('a new board snapshot retires removed references and preserves the last good run on failure', async () => {
  const cwd = process.cwd();
  try {
    process.chdir(mkdtempSync(join(tmpdir(), 'studio-boards-')));
    const dir = await publishBoards('boards-A', async (d) => writeFileSync(d + '/prior.jpg', 'old'));
    await assert.rejects(
      publishBoards('boards-A', async () => {
        throw Error('stopped');
      }),
    );
    assert.ok(existsSync(dir + '/prior.jpg'));
    await publishBoards('boards-A', async (d) => writeFileSync(d + '/sheet.jpg', 'new'));
    assert.deepEqual(readdirSync(dir).sort(), ['manifest.json', 'sheet.jpg']);
    assert.equal(readdirSync('out/history').length, 1);
  } finally {
    process.chdir(cwd);
  }
});
test('trace grids cover a native frame and reject partial tiles', () => {
  assert.deepEqual(traceGrid(3840, 2160), { side: 2, count: 4, w: 1920, h: 1080, bounces: 3 });
  assert.equal(traceGrid(480, 270).count, 1);
  assert.equal(traceGrid(3840, 2160, 4, 7).bounces, 7);
  for (const side of [0, 1.5, 7, 9]) assert.throws(() => traceGrid(1920, 1080, side));
  assert.throws(() => traceGrid(1920, 1080, 1, 0));
});
test('two-bone reach handles a rotated parent, overreach and degenerate poles', () => {
  const base = new T.Group(),
    a = new T.Bone(),
    b = new T.Bone(),
    c = new T.Bone();
  base.add(a);
  a.add(b);
  b.add(c);
  b.position.y = 1;
  c.position.x = 1;
  base.rotation.x = 0.29;
  for (const x of [1.7, 0, 4, -1.9]) {
    const target = new T.Vector3(x, 0, 0);
    const miss = twoBone(a, b, c, target, target);
    assert.ok(Math.abs(miss - Math.max(0, Math.abs(x) - 2)) < 1e-5);
    assert.ok(Math.abs(positionOf(c).distanceTo(positionOf(b)) - 1) < 1e-6);
  }
});
test('trace restarts ignore corrupt tiles, changed assets and insufficient samples', () => {
  const dir = mkdtempSync(join(tmpdir(), 'restart-'));
  const options = { source: 'abc', grid: traceGrid(320, 180, 2), samples: 8, gpu: { vendor: 'nvidia' } };
  const cache = traceCheckpoint(dir, options);
  const png = Buffer.alloc(24);
  png.writeUInt32BE(160, 16);
  png.writeUInt32BE(90, 20);
  const data = { minimum: 8, gpu: options.gpu };
  cache.save(25, 2, png, data);
  assert.deepEqual(cache.read(25, 2), { info: data, png });
  assert.equal(cache.read(25, 1), undefined);
  assert.equal(traceCheckpoint(dir, { ...options, source: 'def' }).read(25, 2), undefined);
  cache.save(25, 2, png, { ...data, minimum: 7 });
  assert.equal(cache.read(25, 2), undefined);
  cache.save(25, 2, png, data);
  writeFileSync(join(dir, cache.key, '25', '2.png'), Buffer.from('interrupted'));
  assert.equal(cache.read(25, 2), undefined);
  assert.throws(() => sequenceFilters({ temporal: true }, 4));
  const chain = sequenceFilters({ temporal: true, sharp: true }, 6)[1];
  assert.match(chain, /trim=end_frame=6.*atadenoise.*unsharp/);
});
if (existsSync('checks/performer.test.mjs')) await import('./checks/performer.test.mjs');
if (existsSync('checks/casting.test.mjs')) await import('./checks/casting.test.mjs');
