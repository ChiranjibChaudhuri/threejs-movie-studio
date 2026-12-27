import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { validate } from './validate.mjs';
import { reconstruct } from './neural.mjs';
import { contiguous, normalize, writeModel } from './mesh.mjs';

const { values: o } = parseArgs({
  options: {
    image: { type: 'string' },
    back: { type: 'string' },
    output: { type: 'string' },
    height: { type: 'string' },
    resolution: { type: 'string' },
    rig: { type: 'boolean' },
    project: { type: 'boolean' },
    full: { type: 'boolean' },
    offline: { type: 'boolean' },
    force: { type: 'boolean' },
    fern: { type: 'boolean' },
  },
});
if (!o.fern && !o.image)
  throw Error('Use --image reference/subject.png [--rig] or --fern for the sample');
if (o.fern && (o.image || o.back))
  throw Error('The Fern calibration belongs to reference/Fern.png only');
const file = o.image ?? 'reference/Fern.png',
  output = resolve(o.output ?? (o.fern ? 'media/Fern.glb' : 'out/reconstructed.glb'));
if (!output.endsWith('.glb') || (existsSync(output) && !o.force))
  throw Error('Choose a new .glb output or use --force to replace an existing model');
const bytes = readFileSync(file);
const digest = createHash('sha256').update(bytes).digest('hex');
if (o.fern && digest !== '4998039faacfb45d0c935d6d91571e098303713deec3a7d45293d4e1dc86407c')
  throw Error('Use --image for a different character');
const options = {
  height: Number(o.height ?? 1.6),
  project: !!(o.project || o.back),
  back: o.back ? readFileSync(o.back) : undefined,
  rig: !!(o.rig || o.fern),
  full: !!o.full,
  offline: !!o.offline,
  resolution: Number(o.resolution ?? (o.fern ? 192 : 144)),
};
if (o.fern) {
  options.back = readFileSync('reference/Fern-rear.png');
  if (
    createHash('sha256').update(options.back).digest('hex') !==
    '43450f5a90d6e8315cc4e096f48171d82efb23c969112b684721072905c4fd97'
  )
    throw Error('Unexpected rear image for Fern');
  options.bounds = (x, y, z) =>
    y < 0.29 && y > 0 ? -0.008 + 1.8 * x * x - z - 0.08 * Math.max(0, (Math.abs(x) - 0.13) * 9) : -1;
  options.fit = JSON.parse(readFileSync('reference/Fern-fit.json', 'utf8'));
}
if (!(Number.isFinite(options.height) && options.height > 0))
  throw Error('Height must be positive in metres');
const raw = await reconstruct(bytes, options);
const mesh = options.rig ? contiguous(raw) : raw;
normalize(mesh, options);
const glb = await writeModel(mesh, bytes, options);
const validation = await validate(glb);
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output + '.tmp', glb);
renameSync(output + '.tmp', output);
console.log(output, {
  sha256: digest,
  vertices: mesh.positions.length,
  triangles: mesh.indices.length / 3,
  rig: options.rig,
  validation,
});
