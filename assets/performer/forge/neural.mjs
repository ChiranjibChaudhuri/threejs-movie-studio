import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import * as ort from 'onnxruntime-node';
import isosurface from 'isosurface';
import { PNG } from 'pngjs';

const revision = '01b2f1add36601f964a89fd8a3159919ced4aa40';
const hashes = {
  triposr_encoder_int8: '0439dd35121fde195e73f93b0d81113be67ef9c1caa1db6498ae6c16e12fe089',
  triposr_encoder: '652b9bfe8851d6631b1e5a4532fa89fe9654086c0589c560b2bfc60cc5344bd7',
  triposr_decoder: '68ab06fb5ed4646c6dc15293ec83de62ba11d50294030795e860bea96cd81706',
};
const sha = (b) => createHash('sha256').update(b).digest('hex');
async function openModel(dir, name, offline) {
  const file = resolve(dir, name + '.onnx');
  if (!existsSync(file)) {
    if (offline) throw Error('Missing ' + file);
    console.log('Downloading pinned ' + name + '. Inputs stay on this computer.');
    const response = await fetch(
      'https://huggingface.co/fernandotonon/QtMeshEditor-triposr-onnx/resolve/' +
        revision +
        '/' +
        name +
        '.onnx',
      { signal: AbortSignal.timeout(600000) },
    );
    if (!response.ok) throw Error('Model download HTTP ' + response.status);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (sha(bytes) !== hashes[name]) throw Error('Unexpected model data for ' + name);
    writeFileSync(file + '.tmp', bytes);
    renameSync(file + '.tmp', file);
  }
  if (sha(readFileSync(file)) !== hashes[name]) throw Error('Model digest mismatch for ' + name);
  return ort.InferenceSession.create(file, {
    executionProviders: ['cpu'],
    intraOpNumThreads: 4,
    interOpNumThreads: 1,
    logSeverityLevel: 3,
  });
}
export function inputTensor({ width: w, height: h, data }) {
  let background = 0;
  let x0 = w,
    y0 = h,
    x1 = 0,
    y1 = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (data[4 * (w * y + x) + 3] < 128) {
        background++;
        continue;
      }
      x0 = Math.min(x, x0);
      x1 = Math.max(x, x1);
      y0 = Math.min(y, y0);
      y1 = Math.max(y, y1);
    }
  if (!background) throw Error('Use a transparent PNG cutout of one subject');
  if (x1 - x0 < 32 || y1 - y0 < 32) throw Error('Use one isolated subject at least 32 pixels across');
  const a = new Float32Array(512 * 512 * 3);
  const size = Math.max(x1 - x0 + 1, y1 - y0 + 1) / 0.85;
  for (let y = 0; y < 512; y++)
    for (let x = 0; x < 512; x++) {
      for (const u of [0.25, 0.75])
        for (const v of [0.25, 0.75]) {
          const i = Math.floor(((x + u - 256) * size) / 512 + (x0 + x1 + 1) * 0.5),
            j = Math.floor(((y + v - 256) * size) / 512 + (y0 + y1 + 1) * 0.5);
          const k = 4 * (j * w + i),
            inside = i >= 0 && j >= 0 && i < w && j < h;
          for (let c = 0; c < 3; c++)
            a[c * 512 * 512 + y * 512 + x] +=
              0.25 * (inside ? 0.5 + (data[k + c] / 255 - 0.5) * (data[k + 3] / 255) : 0.5);
        }
    }
  return new ort.Tensor('float32', a, [1, 3, 512, 512]);
}
export async function reconstruct(
  bytes,
  {
    dir = 'forge/models',
    full = false,
    offline = false,
    resolution: n = 144,
    threshold = 25,
    bounds,
  } = {},
) {
  if (!Number.isInteger(n) || n < 48 || n > 256 || !Number.isFinite(threshold) || threshold <= 0)
    throw Error('Resolution 48–256, positive density threshold required');
  mkdirSync(dir, { recursive: true });
  const model = full ? 'triposr_encoder' : 'triposr_encoder_int8';
  const image = inputTensor(PNG.sync.read(bytes));
  const path = resolve(dir, model + '-' + sha(bytes) + '-v1.bin');
  let codes;
  if (existsSync(path)) {
    const raw = readFileSync(path);
    codes = new ort.Tensor(
      'float32',
      new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4),
      [1, 3, 40, 64, 64],
    );
  } else {
    const encoder = await openModel(dir, model, offline);
    try {
      console.log('Encoding', model);
      const out = await encoder.run({ [encoder.inputNames[0]]: image });
      codes = out[encoder.outputNames[0]];
      writeFileSync(path, Buffer.from(codes.data.buffer, codes.data.byteOffset, codes.data.byteLength));
    } finally {
      await encoder.release();
    }
  }
  const decoder = await openModel(dir, 'triposr_decoder', offline);
  const step = 1.74 / (n - 1),
    grid = (i) => i * step - 0.87;
  const density = new Float32Array(n ** 3);
  async function query(length, sample, put) {
    for (let k = 0; k < length; k += 32768) {
      const count = Math.min(length - k, 32768),
        pts = new Float32Array(3 * count);
      for (let j = 0; j < count; j++) pts.set(sample(k + j), 3 * j);
      const output = await decoder.run({
        scene_codes: codes,
        points: new ort.Tensor('float32', pts, [1, count, 3]),
      });
      put(k, output);
    }
  }
  try {
    console.log('Sampling', n ** 3, 'points');
    await query(
      density.length,
      (i) => [grid(i % n), grid(Math.floor(i / n) % n), grid(Math.floor(i / (n * n)))],
      (k, o) => density.set(o.density.data, k),
    );
    // A sculpt can bound known empty regions, e.g. a phantom projection behind a jacket.
    const mesh = isosurface.surfaceNets([n, n, n], (x, y, z) => {
      const d = threshold - density[x + n * (y + n * z)];
      if (!bounds || d >= 0) return d;
      return Math.max(d, bounds(grid(y), grid(z), grid(x)) * 4000);
    });
    if (!mesh.cells.length) throw Error('No surface at this density threshold');
    const points = mesh.positions.map((p) => p.map(grid)),
      colors = new Float32Array(3 * points.length);
    await query(
      points.length,
      (i) => points[i],
      (k, o) => colors.set(o.color.data, 3 * k),
    );
    // Rotate the field into Three.js space, +Y up and +Z toward the camera.
    return {
      positions: points.map(([x, y, z]) => [y, z, x]),
      indices: mesh.cells.flat(),
      colors: Array.from(colors),
      revision,
    };
  } finally {
    await decoder.release();
  }
}
