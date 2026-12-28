import { assetCredits } from './credits.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as T from 'three';
import { timeline } from './src/timeline.js';
import { bakeDrape } from './src/shared/drape.js';
import { pairedCapture } from './src/shared/paired.js';
import { motionCapture } from './src/shared/mocap.js';
import { fitFace, validateFace } from './src/shared/scan.js';
import { importFace } from './import-face.mjs';
import { exposureSamples } from './src/shared/direction.js';
import { shiftLens } from './src/shared/cinema.js';
const V = (...args) => new T.Vector3(...args);
test('Standalone exports carry relevant motion and profile credits', () => {
  const credits = (stage, human) => assetCredits([{ shot: { stage, human } }]);
  const h = {
    costume: 'martial',
    faces: ['media/rin.json'],
    pair: { takes: ['media/parry-20.bvh', 'media/parry-21.bvh'] },
  };
  assert.match(credits('duel', h), /Digital Reality Lab.+mocap/);
  assert.doesNotMatch(credits('portrait', h), /mocap/);
  assert.equal(credits('duel', { ...h, motion: 'authored', costume: 'armor' }), '');
  assert.equal(credits('portrait', { faces: ['media/custom.json'] }), '');
});
const duel = existsSync('src/shared/parry.js');
const film = {
  seed: 0,
  width: 320,
  height: 180,
  fps: 24,
  shots: [{ stage: 'duel', id: 'Test', frames: 4 }],
};

test('Validate actor options on the edit and reject unsafe or incomplete paths', () => {
  const pair = { takes: ['media/a.bvh', 'media/b.bvh'], contact: [0.4, 0.55] };
  const human = { skin: true, faces: ['media/f.json'], pair, dynamics: 'full' };
  const shot = { ...film.shots[0], human: { pair: false, dynamics: 'cloth' } };
  const inherited = timeline({ ...film, human, shots: [shot] }).cuts[0].shot.human;
  assert.deepEqual(inherited, { ...human, pair: false, dynamics: 'cloth' });
  for (const bad of [
    { pair: { ...pair, takes: ['media/a.bvh'] } },
    { pair: { ...pair, contact: [0, -1] } },
    { pair: { ...pair, takes: ['media/a.bvh', '../b.bvh'] } },
    { faces: ['media/../bad.json'] },
    { skin: 42 },
    { dynamics: 'yes' },
  ])
    assert.throws(() => timeline({ ...film, human: bad }), /human/);
});
test('Paired tracks synchronize at subsecond offsets with different source rates', () => {
  function track(fps, x) {
    return {
      fps,
      duration: 2,
      sample: (t) => ({
        Hips: V(x, 0, 0),
        LeftArm: V(x, 0.51, 0.2),
        RightArm: V(x, 0.51, -0.2),
        RightHand: V(x + t, 1, 0),
      }),
    };
  }
  const a = track(60, -1),
    b = track(24, 1),
    p = pairedCapture(a, b, [0.5, 0.25]);
  assert.equal(p.begin, -0.25);
  assert.equal(p.end, 1.5);
  for (const s of p.sample(0.125)) assert.ok(s.hand.distanceTo(V(0.125, 0, 0)) < 1e-8);
  assert.throws(() => p.sample(-0.3), /outside/);
  assert.throws(() => pairedCapture(a, b, [3, 0.25]), /outside/);
});
test('Moving cloth and hair retain pins and collision clearance across random seeks', () => {
  const drivers = Array.from({ length: 90 }, (_, i) => ({
    position: V(0.1 * Math.sin(i * 0.08), 0.22, 0),
    quaternion: new T.Quaternion(),
    offsetZ: 0.07 * Math.cos(i * 0.07),
    spheres: [{ center: V(0, 0.11, 0), radius: 0.045 }],
  }));
  for (const columns of [1, 3]) {
    const rest = Array.from({ length: 8 * columns }, (_, i) =>
      V(0.019 * (i % columns), -0.038 * Math.floor(i / columns), 0),
    );
    const anim = bakeDrape({ drivers, columns, rest, wind: V(2, 0, -1) });
    const p = anim.sample(0.327);
    anim.sample(0.83);
    anim.sample(0);
    assert.deepEqual(anim.sample(0.327), p);
    for (let i = 0; i < drivers.length; i++) {
      const t = anim.sample(i / 72);
      assert.ok(t[0].distanceTo(drivers[i].position) < 1e-6);
      for (const v of t) {
        assert.ok(v.y >= 0);
        assert.ok(v.distanceTo(V(0, 0.11, 0)) > 0.04495);
      }
    }
    const later = anim.sample(0.5);
    assert.ok(later.at(-1).distanceTo(rest.at(-1).clone().add(drivers[36].position)) > 0.02);
  }
});
test('OBJ face fitting takes the nearest surface and preserves eyes, lips and morph deltas', () => {
  const landmarks = { left: [-0.5, 0, 0], right: [0.5, 0, 0], chin: [0, -2, 0] };
  const quad = (z) =>
    ['v -2 2 ' + z, 'v 2 2 ' + z, 'v 2 -3 ' + z, 'v -2 -3 ' + z, 'f -4 -3 -2 -1'].join('\n');
  const scan = importFace(quad(0.2) + '\n' + quad(0.1), landmarks);
  assert.equal(scan.depth[32 * 81 + 40], 2000);
  assert.throws(() => importFace('', landmarks), /coverage/);
  assert.throws(() => validateFace({ ...scan, depth: [1] }), /profile/);
  const g = new T.BufferGeometry();
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute([0.0316, 1.8324, 0.15, 0, 1.761, 0.17, 0.042, 1.79, 0.144], 3),
  );
  const before = g.attributes.position.clone();
  const deltas = before.clone();
  g.morphTargetsRelative = true;
  g.morphAttributes.position = [deltas];
  assert.equal(fitFace(g, scan), 1);
  assert.ok(g.attributes.position.getZ(2) > before.getZ(2));
  assert.deepEqual(deltas.array, before.array);
  assert.deepEqual(g.attributes.position.array.slice(0, 6), before.array.slice(0, 6));
});
test('Shutter never crosses cuts and off-axis samples keep the subject sharp', () => {
  const shot = {
    offset: 50,
    frames: 41,
    lens: { samples: 6, focus: 2.5, aperture: 0.008, shutter: 152 },
  };
  for (const frame of [0, 18, 40]) {
    const steps = exposureSamples({ shot, frame, fps: 24 });
    assert.equal(steps.length, 6);
    assert.ok(steps[0].time < steps.at(-1).time);
    for (const s of steps) {
      assert.ok(s.time >= 50 / 24 && s.time <= 90 / 24);
      const camera = new T.PerspectiveCamera(32, 16 / 9, 0.01, 100);
      shiftLens(camera, s);
      camera.updateMatrixWorld();
      assert.ok(Math.abs(V(0, 0, -2.5).project(camera).x) < 1e-8);
      assert.ok(Math.abs(V(0, 0, -2.5).project(camera).y) < 1e-8);
    }
  }
});
test(
  'Different scan samples retain distinct contours',
  { skip: !existsSync('media/vale.json') },
  () => {
    const scans = ['rin', 'vale'].map((name) =>
      validateFace(JSON.parse(readFileSync('media/' + name + '.json'))),
    );
    const delta =
      scans[0].depth.reduce((sum, v, i) => sum + Math.abs(v - scans[1].depth[i]), 0) /
      scans[0].depth.length;
    assert.ok(delta > 100);
  },
);
test(
  'Real two-person take changes the lead-in, converges at contact, and releases',
  { skip: !duel },
  async () => {
    const { parry } = await import('./src/shared/parry.js');
    const { boxingPerformance } = await import('./src/shared/boxing.js');
    const { sideStep } = await import('./src/shared/performance-ice.js');
    const { sentinel } = await import('./src/shared/sentinel.js');
    const clips = [20, 21].map((n) =>
      motionCapture(readFileSync('media/parry-' + n + '.bvh', 'utf8')),
    );
    const solo = boxingPerformance(null),
      perform = parry(solo, clips, { contact: [0.4, 0.4] });
    const wrists = [];
    for (const dark of [false, true]) {
      assert.deepEqual(perform(70, dark), solo(70, dark));
      const before = perform(54.5, dark);
      assert.ok(before.wrist.mix > 0);
      const data = perform(58, dark);
      assert.ok(before.wrist.hand.distanceTo(data.wrist.hand) > 0.01);
      assert.deepEqual(before, perform(54.5, dark));
      const rig = sentinel(new T.Scene(), dark, { costume: 'martial', detail: 'draft' });
      const p = rig.pose(data, 58);
      wrists.push(p.hands[1]);
      if (dark) wrists.at(-1).z += sideStep(58);
    }
    assert.ok(Math.abs(wrists[0].distanceTo(wrists[1]) - 0.116) < 1e-6);
    clips.forEach((c) => c.dispose());
  },
);
