import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { faceTrack, bindFace, expressions, inspectFace } from './src/shared/performance.js';
import { aimEyes } from './src/shared/gaze.js';
import { prepareMap, surface } from './src/shared/look.js';
import { studySource } from './boards.mjs';
import { readFileSync } from 'node:fs';

test('beats carry through holds, lead with the eyes, blink together and reverse exactly', () => {
  const sample = faceTrack({
    beats: [{ at: 0 }, { at: 1, mood: 'joy' }, { at: 2, mood: 'joy' }, { at: 3 }],
    mouthLag: 0.2,
    gaze: [
      [0, -0.2, 0.45],
      [1, 0.3, 0.8],
    ],
    blinks: [1.5],
  });
  const peak = sample(1.5);
  assert.equal(peak.weights.eyeBlinkLeft, 1);
  assert.equal(peak.weights.eyeBlinkRight, 1);
  assert.equal(peak.weights.eyeLookUpLeft, 0);
  assert.equal(peak.weights.eyeSquintRight, 0);
  assert.equal(sample(0.1).weights.mouthSmileLeft, 0);
  assert.ok(sample(0.1).weights.cheekSquintLeft > 0);
  assert.ok(peak.weights.mouthSmileLeft > peak.weights.mouthSmileRight);
  assert.equal(sample(9).weights.mouthSmileRight, 0);
  assert.deepEqual(sample(1.5), peak);
  assert.equal(sample(0).weights.eyeLookInLeft, 0.2);
  assert.equal(sample(0).weights.eyeLookOutRight, 0.2);
  for (const mood of Object.keys(expressions)) {
    const values = Object.values(faceTrack({ beats: [{ at: 0, mood }] })(0).weights);
    assert.ok(values.every((x) => x >= 0 && x <= 1));
  }
  for (const options of [
    { beats: [] },
    { beats: [{ at: 0, mood: 'unknown' }] },
    {
      gaze: [
        [0, 0, 1],
        [0, 0, 0],
      ],
    },
    { blinks: [NaN] },
  ])
    assert.throws(() => faceTrack(options));
});

test('M/B/P closes a smiling face, vowel takes the jaw, silence restores the performance', () => {
  for (const mode of ['components', 'named']) {
    const at = faceTrack({
      beats: [{ at: 0, mood: 'joy' }],
      speech: {
        start: 2,
        mode,
        cues: [
          { start: 0, end: 0.2, value: 'A' },
          { start: 0.2, end: 0.5, value: 'D' },
        ],
      },
    });
    const closure = at(2.1).weights,
      vowel = at(2.3).weights;
    assert.equal(closure.jawOpen, 0);
    assert.equal(closure.mouthSmileLeft, 0);
    assert.ok(closure.cheekSquintLeft > 0);
    if (mode === 'named') {
      assert.equal(vowel.jawOpen, 0);
      assert.equal(vowel.viseme_aa, 1);
      assert.equal(closure.viseme_PP, 1);
    } else assert.ok(vowel.jawOpen > 0.35);
    assert.deepEqual(at(2.65), at(1.99));
  }
});

test('rig inspection distinguishes named empty shapes from usable deformations', () => {
  for (const relative of [true, false]) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([0, 1, 0], 3));
    g.morphTargetsRelative = relative;
    g.morphAttributes.position = [0, 1].map(
      (x) => new T.Float32BufferAttribute([x, relative ? 0 : 1, 0], 3),
    );
    const m = new T.Mesh(g);
    m.morphTargetDictionary = { empty: 0, smile: 1 };
    assert.deepEqual(inspectFace(m)[0].empty, ['empty']);
  }
});
test('one performance drives split meshes without stale poses or unrelated writes', () => {
  const actor = new T.Group();
  for (let i = 0; i < 2; i++) {
    const m = new T.Mesh();
    m.morphTargetDictionary = { 'eyeBlink.L': 0, Grin: 1, costume: 2 };
    m.morphTargetInfluences = [0.1, 0.9, 0.7];
    actor.add(m);
  }
  const face = bindFace(actor, {
    aliases: { mouthSmileRight: 'Grin' },
    required: ['eyeBlinkLeft', 'mouthSmileRight'],
  });
  face.apply({ weights: { eyeBlinkLeft: 2, mouthSmileRight: -0.4 } });
  for (const m of actor.children) assert.deepEqual(m.morphTargetInfluences, [1, 0, 0.7]);
  face.apply({ weights: {} });
  for (const m of actor.children) assert.deepEqual(m.morphTargetInfluences, [0, 0, 0.7]);
  assert.throws(() => bindFace(actor, { required: ['jawOpen'] }), /jawOpen/);
  assert.throws(() => bindFace(actor, { aliases: { jawOpen: 'eyeBlinkLeft' } }), /alias/);
  assert.throws(() => bindFace(new T.Group()), /Missing face/);
});

test('independent eye axes intersect a common target through a rotated head and clamp on extremes', () => {
  const head = new T.Group(),
    eyes = [new T.Group(), new T.Group()];
  head.position.set(1, 2, -1);
  head.rotation.y = 0.08;
  head.add(...eyes);
  eyes[0].position.x = -0.03;
  eyes[1].position.x = 0.03;
  const look = aimEyes(eyes),
    target = new T.Vector3(1.1, 2.12, 1);
  const first = look(target);
  assert.ok(first[0].yaw > first[1].yaw);
  assert.ok(look(new T.Vector3(10, 2, 0)).every((a) => a.limited));
  assert.deepEqual(look(target), first);
  for (const eye of eyes) {
    const expected = target.clone().sub(eye.getWorldPosition(new T.Vector3())).normalize();
    assert.ok(eye.getWorldDirection(new T.Vector3()).distanceTo(expected) < 1e-6);
  }
});

test('physical variants preserve maps and distinguish color from data', () => {
  const map = prepareMap(new T.Texture(), 'map');
  assert.equal(map.colorSpace, T.SRGBColorSpace);
  assert.equal(map.flipY, false);
  const normalMap = prepareMap(new T.Texture(), 'normalMap', { gltf: false });
  assert.equal(normalMap.colorSpace, T.NoColorSpace);
  assert.equal(normalMap.flipY, true);
  const source = new T.MeshStandardMaterial({ map, normalMap, roughness: 0.74, alphaTest: 0.4 });
  const out = surface(source, 'skin');
  assert.ok(out.isMeshPhysicalMaterial && Object.hasOwn(out.defines, 'PHYSICAL'));
  assert.equal(out.normalMap, normalMap);
  assert.equal(out.alphaTest, 0.4);
  assert.equal(out.map, map);
  assert.equal(source.roughness, 0.74);
  assert.ok(surface(source, 'cornea').roughness < out.roughness);
  assert.ok(surface(source, 'cloth').sheen > 0);
  assert.throws(() => surface(source, 'unknown'));
});

test('board references stay local and demand valid shot-relative frames', () => {
  const shot = { id: 'A', frames: 4, study: { reference: '../a.png', frames: [2] } };
  assert.throws(() => studySource(shot), /filename/);
  shot.study.reference = 'a.png';
  shot.study.frames = [4];
  assert.throws(() => studySource(shot), /frames/);
  shot.study.frames = [1];
  shot.study.zones = [{ name: 'Sky', frame: 1, guide: [0, 0, 0.1, 0.1], render: [0, 0.8, 0.2, 0.5] }];
  assert.throws(() => studySource(shot), /rectangles/);
  const film = JSON.parse(readFileSync('film.json', 'utf8').replace(/^\uFEFF/, ''));
  for (const shot of film.shots) if (shot.study) assert.ok(studySource(shot));
});
