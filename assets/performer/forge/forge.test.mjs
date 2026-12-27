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

test('back projection uses a separate UV island and single-view output preserves the rear', async () => {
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
  const front = PNG.sync.write(png);
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i + 2] = png.data[i];
    png.data[i] = 0;
  }
  const dual = await writeModel(mesh, front, { height: 1, project: true, back: PNG.sync.write(png) });
  assert.deepEqual(await validate(dual), { errors: 0, warnings: 0 });
  const root = (await new NodeIO().readBinary(dual)).getRoot();
  const geom = root.listMeshes()[0].listPrimitives()[0];
  const coords = geom.getAttribute('TEXCOORD_0');
  const us = Array.from({ length: coords.getCount() }, (_, i) => coords.getElement(i, [])[0]);
  assert.ok(Math.min(...us) < 0.45 && Math.max(...us) > 0.55);
  const atlas = PNG.sync.read(Buffer.from(root.listTextures()[0].getImage()));
  assert.ok(atlas.width > 2 * png.width);
  assert.ok(atlas.data.some((c, i) => i % 4 === 2 && c > 0 && atlas.data[i - 2] === 0));
  const bytes = await writeModel(mesh, front, { height: 1, project: true });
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
