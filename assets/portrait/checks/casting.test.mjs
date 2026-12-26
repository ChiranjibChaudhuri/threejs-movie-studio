import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as T from 'three';
import { proportions, panels, fitCharacter, validateShape } from '../src/shared/fit.js';
import { portraitTrack, refineHead, sculpt, facialFolds } from '../src/shared/sculpt.js';
import character from '../src/shared/character.json' with { type: 'json' };

function sample() {
  const points = Array.from({ length: 478 }, () => [100, 100, 0]);
  for (const [a, b, w, y] of [
    [468, 473, 64, 90],
    [159, 145, 9, 87],
    [386, 374, 9, 87],
    [234, 454, 142, 104],
    [172, 397, 115, 174],
    [98, 327, 38, 136],
    [61, 291, 55, 161],
  ]) {
    points[a] = [100 - w / 2, y, 0];
    points[b] = [100 + w / 2, y, 0];
  }
  for (const [i, y] of [
    [152, 211],
    [0, 150],
    [17, 175],
    [13, 162],
    [14, 163],
    [2, 141],
  ])
    points[i][1] = y;
  points[4][2] = -18;
  return { points, channels: { eyeBlinkLeft: 0.08, mouthSmileLeft: 0.06, browDownRight: 0.19 } };
}

test('a separate concept file can supply a pose and bad panel coordinates fail', () => {
  const front = [0, 0, 1, 1],
    spec = { image: 'head.png', front, poses: { joy: { file: 'laugh.jpg', rect: front } } };
  assert.deepEqual(
    panels(spec).map((x) => x.file),
    ['head.png', 'laugh.jpg'],
  );
  assert.throws(() => panels({ ...spec, front: [0.6, 0, 0.6, 1] }), /front/);
  assert.throws(() => panels({ ...spec, poses: { front } }), /panel/);
});
test('scale-independent measurements, bounded fitting and resting expression removal', () => {
  const front = sample(),
    joy = sample();
  assert.deepEqual(proportions(front.points), proportions(front.points.map((p) => p.map((x) => 2 * x))));
  joy.channels.mouthSmileLeft = 0.75;
  joy.channels.eyeBlinkLeft = 0.9;
  joy.points[14][1] += 6;
  front.points[397][0] += 50;
  const { character, measurements } = fitCharacter({ front, joy });
  assert.equal(character.shape.jaw, 12);
  assert.ok(measurements.limited.includes('jaw'));
  assert.equal(character.poses.joy.mouthSmileLeft, 0.69);
  assert.ok(character.poses.joy.jawOpen > 0);
  assert.equal(character.poses.joy.eyeBlinkLeft, undefined);
  assert.throws(() => validateShape({ ...character.shape, lip: 10 }), /lip/);
  front.points[1][0] = 156;
  assert.throws(() => fitCharacter({ front }), /straight-on/);
});
test('a detected pose can mix with a mood while authored overrides and blinks retain control', () => {
  const library = { shy: { mouthSmileLeft: 0.72, browInnerUp: 0.33 } };
  const beat = { at: 0, pose: 'shy', mood: 'neutral', poseMix: 0.5, set: { browInnerUp: 0.27 } };
  const track = portraitTrack({ beats: [beat], blinks: [0.1] }, library);
  assert.equal(track(0.1).weights.mouthSmileLeft, 0.36);
  assert.equal(track(0.1).weights.browInnerUp, 0.27);
  assert.equal(track(0.1).weights.eyeBlinkRight, 1);
  assert.throws(() => portraitTrack({ beats: [{ ...beat, poseMix: 1.2 }] }, library), /mix/);
  assert.throws(() => portraitTrack({ beats: [beat] }, {}), /shy/);
});
test('the sculpt carries the full rig, skin weights, seams and speech shapes through refinement', async () => {
  const loader = new GLTFLoader();
  loader.register(() => ({ name: 'SKIP_IMAGE_DECODE', loadTexture: async () => new T.Texture() }));
  const b = readFileSync('media/rowan.glb');
  const { scene } = await loader.parseAsync(
    b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
    '',
  );
  let body;
  scene.traverse((m) => {
    if (m.material?.name.includes('.Body.')) body = m;
  });
  const g = body.geometry,
    base = g.attributes.position.clone(),
    shapes = g.morphAttributes.position;
  const jaw = body.morphTargetDictionary.jawOpen;
  sculpt(g, { ...character.shape, jaw: 6 });
  assert.ok(g.attributes.position.array.some((v, i) => Math.abs(v - base.array[i]) > 0.0001));
  assert.ok(
    g.attributes.position.array.every(
      (v, i) => base.getY(Math.floor(i / 3)) > 1.68 || v === base.array[i],
    ),
  );
  refineHead(g);
  facialFolds(body);
  const { position: p, skinWeight: w, skinIndex: j } = g.attributes;
  assert.ok(p.count > base.count);
  assert.ok(g.index.array.every((i) => i < p.count));
  assert.equal(g.morphAttributes.position.length, 67);
  assert.deepEqual(g.morphAttributes.position[jaw].array.slice(0, base.count * 3), shapes[jaw].array);
  assert.ok(
    g.morphAttributes.position.every((d) => d.count === p.count && d.array.every(Number.isFinite)),
  );
  assert.ok(j.array.every((v) => v < body.skeleton.bones.length));
  for (let i = base.count; i < p.count; i++)
    assert.ok(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 1e-5);
});
