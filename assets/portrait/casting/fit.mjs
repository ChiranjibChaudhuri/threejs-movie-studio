import {
  mkdirSync,
  readFileSync,
  existsSync,
  writeFileSync,
  renameSync,
  realpathSync,
  copyFileSync,
} from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { launch, selectGpu } from '../gpu.mjs';
import { fitCharacter, panels } from '../src/shared/fit.js';

process.chdir(dirname(fileURLToPath(new URL('../film.json', import.meta.url))));
const { values } = parseArgs({
  options: {
    apply: { type: 'boolean' },
    config: { type: 'string', default: 'cast.json' },
    offline: { type: 'boolean' },
  },
});
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
function reference(file) {
  const path = realpathSync(resolve('reference', file));
  if (!path.startsWith(realpathSync('reference') + sep))
    throw Error('Expected a local file under reference/');
  return readFileSync(path);
}
const spec = JSON.parse(
  reference(values.config)
    .toString('utf8')
    .replace(/^\uFEFF/, ''),
);
const inputs = panels(spec);
const sources = new Map(inputs.map(({ file }) => [file, null]));
for (const file of sources.keys()) sources.set(file, reference(file));
const library = 'casting/node_modules/@mediapipe/tasks-vision/';
if (!existsSync(library + 'vision_bundle.mjs'))
  throw Error('Run npm --prefix casting ci --ignore-scripts first');
const url =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const digest = '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff';
const cache = 'casting/face_landmarker.task';
mkdirSync('out/casting', { recursive: true });
if (!existsSync(cache)) {
  if (values.offline) throw Error('Missing cached model ' + cache);
  console.log('Downloading Face Landmarker model from Google. Reference images stay local.');
  const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw Error('Model download HTTP ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (hash(bytes) !== digest) throw Error('Unexpected Face Landmarker weights');
  writeFileSync(cache, bytes);
}
const model = readFileSync(cache);
if (hash(model) !== digest) throw Error('Model checksum mismatch at ' + cache);
const { browser } = await launch(selectGpu({}));
let faces;
try {
  // The page has no network access. Playwright supplies a closed set of local artifacts.
  const page = await browser.newPage({ serviceWorkers: 'block' });
  const origin = 'https://casting.invalid/';
  const routes = new Map([
    ['', ['text/html', '<!doctype html><title>Local character fit</title>']],
    ['model', ['application/octet-stream', model]],
    ...Array.from(sources.values(), (bytes, i) => ['image' + i, ['application/octet-stream', bytes]]),
  ]);
  for (const file of [
    'vision_bundle.mjs',
    ...['internal', 'nosimd_internal'].flatMap((k) =>
      ['js', 'wasm'].map((ext) => 'wasm/vision_wasm_' + k + '.' + ext),
    ),
  ]) {
    routes.set(file, [
      file.endsWith('wasm') ? 'application/wasm' : 'text/javascript',
      readFileSync(library + file),
    ]);
  }
  await page.route('**/*', (route) => {
    const u = route.request().url();
    const hit = u.startsWith(origin) && routes.get(u.slice(origin.length));
    return hit ? route.fulfill({ contentType: hit[0], body: hit[1] }) : route.abort();
  });
  await page.goto(origin);
  faces = await page.evaluate(
    async (entries) => {
      const { FilesetResolver, FaceLandmarker } = await import('/vision_bundle.mjs');
      const engine = await FaceLandmarker.createFromOptions(
        await FilesetResolver.forVisionTasks('/wasm'),
        {
          baseOptions: { modelAssetPath: '/model', delegate: 'CPU' },
          numFaces: 2,
          runningMode: 'IMAGE',
          outputFaceBlendshapes: true,
        },
      );
      const result = {},
        images = new Map();
      try {
        for (const { key, source, rect } of entries) {
          if (!images.has(source))
            images.set(source, await createImageBitmap(await (await fetch('/image' + source)).blob()));
          const pic = images.get(source);
          const [x, y, w, h] = rect.map((v, i) => v * (i % 2 ? pic.height : pic.width));
          if (Math.min(w, h) < 96) throw Error(key + ' needs a larger panel (at least 96 px per side)');
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(w);
          canvas.height = Math.round(h);
          canvas.getContext('2d').drawImage(pic, x, y, w, h, 0, 0, canvas.width, canvas.height);
          const { faceLandmarks, faceBlendshapes } = engine.detect(canvas);
          if (faceLandmarks.length !== 1)
            throw Error('Expected one visible face in ' + key + ', found ' + faceLandmarks.length);
          result[key] = {
            points: faceLandmarks[0].map(({ x, y, z }) => [
              x * canvas.width,
              y * canvas.height,
              z * canvas.width,
            ]),
            channels: Object.fromEntries(
              faceBlendshapes[0].categories.map((c) => [c.categoryName, c.score]),
            ),
          };
        }
      } finally {
        engine.close();
        for (const bitmap of images.values()) bitmap.close();
      }
      return result;
    },
    inputs.map(({ key, file, rect }) => ({ key, rect, source: [...sources.keys()].indexOf(file) })),
  );
} finally {
  await browser.close();
}
const { character, measurements } = fitCharacter(faces);
const encode = (v) => JSON.stringify(v, null, 2) + '\n';
const json = encode(character);
const path = 'src/shared/character.json';
writeFileSync(
  'out/casting/measurements.json',
  encode({
    inputs: inputs.map((p) => ({ ...p, sha256: hash(sources.get(p.file)) })),
    measurements,
    model: digest,
  }),
);
writeFileSync('out/casting/character.json', json);
console.log(json);
if (values.apply) {
  const film = JSON.parse(readFileSync('film.json', 'utf8').replace(/^\uFEFF/, ''));
  for (const shot of film.shots)
    if (shot.stage === 'portrait')
      for (const { pose } of shot.performance?.beats ?? [])
        if (pose !== undefined && !Object.hasOwn(character.poses, pose))
          throw Error(
            'Missing pose ' +
              pose +
              ' for ' +
              shot.id +
              '. Update the shot or pose list before applying.',
          );
  const current = existsSync(path) ? readFileSync(path) : null;
  if (current && current.toString() !== json)
    copyFileSync(path, 'out/casting/previous-' + hash(current).slice(0, 12) + '.json');
  writeFileSync(path + '.tmp', json);
  renameSync(path + '.tmp', path);
  console.log('Applied', path);
} else console.log('Preview in out/casting. Repeat with --apply to use this character.');
