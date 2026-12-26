import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { NodeIO } from '@gltf-transform/core';
import { inputTensor } from './neural.mjs';
import { validate } from './validate.mjs';
import { writeModel, contiguous } from './mesh.mjs';

test('single-view input rejects empty and opaque images', () => {
  const png = new PNG({ width: 70, height: 90 });
  png.data.fill(0);
  assert.throws(() => inputTensor(png), /isolated/);
  png.data.fill(255);
  assert.throws(() => inputTensor(png), /transparent/);
});

test('a projected asymmetric cutout has an untextured rear and valid GLB', async () => {
  const png = new PNG({ width: 116, height: 70 });
  png.data.fill(0);
  for (let i = 10; i < 62; i++)
    for (let j = 40; j < 100; j++) {
      const k = 4 * (i * 116 + j);
      png.data[k] = 255;
      png.data[k + 3] = 255;
    }
  const mesh = contiguous({
    positions: [
      [-0.5, 0, 0],
      [0.5, 0, 0],
      [0, 1, 0],
      [0, 0.3, -0.7],
      [6, 5, 7],
    ],
    colors: Array(15).fill(0.3),
    indices: [0, 1, 2, 0, 2, 3, 2, 1, 3, 1, 0, 3],
  });
  assert.equal(mesh.positions.length, 4);
  const bytes = await writeModel(mesh, PNG.sync.write(png), { height: 1, project: true });
  assert.deepEqual(await validate(bytes), { errors: 0, warnings: 0 });
  const doc = await new NodeIO().readBinary(bytes),
    prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const uv = prim.getAttribute('TEXCOORD_0'),
    indices = prim.getIndices();
  for (let i = 0; i < indices.getCount(); i++) {
    const v = uv.getElement(indices.getScalar(i), [])[1];
    assert.equal(v > 70 / 134, i >= 3);
  }
});

test('the packaged skinned actor passes Khronos validation', async () => {
  const model = new Uint8Array(readFileSync(new URL('../media/Fern.glb', import.meta.url)));
  assert.deepEqual(await validate(model), { errors: 0, warnings: 0 });
});
