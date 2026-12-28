import { assetCredits } from './credits.mjs';
import { mix, transitionGraph } from './mix.mjs';
import { hashFiles, traceCheckpoint, sequenceFilters } from './checkpoint.mjs';
import { traceGrid } from './grid.mjs';
import { createServer } from 'node:http';
import {
  createReadStream,
  existsSync,
  statSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  renameSync,
  realpathSync,
  rmSync,
  watch,
} from 'node:fs';
import { resolve, extname, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { launch, selectGpu, diagnose, selectEncoder, encoderSpec } from './gpu.mjs';
import { sheets, publishBoards, studySheet } from './boards.mjs';
import { matchLight } from './match.mjs';
import { timeline, subtitles } from './src/timeline.js';
import { preflight } from './quality.mjs';
import { thermalMonitor } from './thermal.mjs';

process.chdir(dirname(fileURLToPath(import.meta.url)));
const {
  values: opts,
  positionals: [action, ...extra],
} = parseArgs({
  allowPositionals: true,
  options: {
    width: { type: 'string' },
    shot: { type: 'string' },
    frame: { type: 'string' },
    samples: { type: 'string' },
    tiles: { type: 'string' },
    bounces: { type: 'string' },
    sharp: { type: 'boolean' },
    resume: { type: 'boolean' },
    temporal: { type: 'boolean' },
    count: { type: 'string' },
    denoise: { type: 'boolean' },
    force: { type: 'boolean' },
    software: { type: 'boolean' },
    gpu: { type: 'string' },
    encoder: { type: 'string' },
    codec: { type: 'string' },
    'bit-depth': { type: 'string' },
    loudnorm: { type: 'boolean' },
    jobs: { type: 'string' },
    'serve-only': { type: 'boolean' },
    draft: { type: 'boolean' },
    exr: { type: 'boolean' },
    port: { type: 'string' },
  },
});
const trace = action === 'trace';
const codec = opts.codec ?? 'h264';
const bitDepth = opts['bit-depth'] === undefined ? 8 : Number(opts['bit-depth']);
const jobs = opts.jobs === undefined ? 1 : Number(opts.jobs);
if (!['h264', 'hevc', 'prores'].includes(codec)) throw Error('Use --codec h264, hevc or prores');
if (![8, 10].includes(bitDepth)) throw Error('Use --bit-depth 8 or 10');
if (!Number.isInteger(jobs) || jobs < 1 || jobs > 8) throw Error('Use --jobs between 1 and 8');
if (opts.exr && (action !== 'boards' || opts.draft))
  throw Error('Use --exr with non-draft boards on a linear stage');
const policy = selectGpu(opts);
if (
  opts.encoder !== undefined &&
  (!['auto', 'x264', 'nvenc'].includes(opts.encoder) || (!trace && action !== 'render'))
)
  throw Error('Use --encoder auto, nvenc or x264 on render or trace');
if (
  extra.length ||
  !['preview', 'check', 'boards', 'render', 'trace', 'match', 'gpu'].includes(action) ||
  (opts['serve-only'] && action !== 'preview') ||
  (!trace &&
    (opts.frame !== undefined ||
      opts.samples !== undefined ||
      opts.count !== undefined ||
      opts.denoise ||
      opts.tiles !== undefined ||
      opts.bounces !== undefined ||
      opts.resume ||
      opts.temporal ||
      opts.sharp))
)
  throw Error(
    'Usage: node studio.mjs gpu|check|preview|boards|match|render [--width 960] [--shot ID] [--draft] [--force] [--exr] [--software] [--codec h264|hevc|prores] [--bit-depth 8|10] [--loudnorm] [--jobs N] [--encoder auto|nvenc|x264] [--serve-only] [--port N] or trace --shot ID --frame 0 [--samples 64] [--count 3] [--denoise] [--tiles 2] [--bounces 3] [--sharp] [--resume] [--temporal] [--encoder auto|nvenc|x264]. GPU selection: --gpu auto|nvidia|default|software',
  );
const film = JSON.parse(readFileSync('film.json', 'utf8').replace(/^\uFEFF/, ''));
if (opts.draft && trace) throw Error('Draft is only for WebGL');
const { cuts, tracks, subs, graphics } = timeline(film);
const { fps } = film;
const selected = opts.shot ? cuts.filter((c) => c.shot.id === opts.shot) : cuts;
const creditLine = assetCredits(selected);
const mediaMetadata = creditLine ? ['-metadata', 'comment=' + creditLine] : [];
if (!selected.length) throw Error('Unknown shot ' + opts.shot);
if (action === 'match' && (selected.length !== 1 || !selected[0].shot.study?.zones?.length))
  throw Error('Select one shot with reference study.zones for match');
const frame = Number(opts.frame ?? 0),
  count = Number(opts.count ?? 1),
  samples = Number(opts.samples ?? 64);
const filtersForTrace = trace ? sequenceFilters(opts, count) : [];
const traceModules = 'trace/node_modules/';
if (trace) {
  if (
    selected.length !== 1 ||
    policy.mode === 'software' ||
    !Number.isSafeInteger(frame) ||
    frame < 0 ||
    frame >= selected[0].shot.frames ||
    !Number.isSafeInteger(count) ||
    count < 1 ||
    frame + count > selected[0].shot.frames ||
    !Number.isSafeInteger(samples) ||
    samples < 1
  )
    throw Error(
      'Trace needs a single --shot, valid local --frame and --count, positive --samples and WebGPU.',
    );
  for (const mod of ['three-gpu-pathtracer', 'three-mesh-bvh'])
    if (!existsSync(traceModules + mod + '/package.json'))
      throw Error(
        'Install optional path tracing tools with npm --prefix ./trace ci --ignore-scripts',
      );
}
if (opts.shot && action === 'preview') throw Error('Use the shot selector in preview.');
const start = selected[0].start,
  end = selected.at(-1).end,
  seconds = (end - start) / fps;
const width = Number(
  opts.width ??
    (['render', 'check'].includes(action)
      ? film.width
      : Math.min(film.width, trace ? 480 : ['match', 'boards'].includes(action) ? 640 : 1280)),
);
const height = 2 * Math.round((width * film.height) / film.width / 2);
if (!Number.isInteger(width) || width % 2 || width < 2 || height < 2)
  throw Error('Use a positive even width');
const grid = trace
  ? traceGrid(
      width,
      height,
      opts.tiles === undefined ? undefined : Number(opts.tiles),
      Number(opts.bounces ?? 3),
    )
  : null;
const capture = action !== 'preview';
const tag =
  (opts.shot ? 'shot-' + opts.shot : 'film') +
  '-' +
  width +
  'x' +
  height +
  (opts.draft ? '-draft' : '');
const cache = 'out/cache';
mkdirSync(cache, { recursive: true });
const ff = (...args) =>
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], {
    stdio: 'inherit',
  });
const probe = (path, stream = 'v') =>
  JSON.parse(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      stream + ':0',
      '-show_streams',
      '-of',
      'json',
      path,
    ]),
  ).streams[0];
const stageFile = (name) => 'src/stages/' + name + '.js';
for (const { shot } of cuts)
  if (!existsSync(stageFile(shot.stage))) throw Error('Missing stage ' + shot.stage);
for (const { file } of tracks) if (!existsSync(file)) throw Error('Missing ' + file);
const diagnostics = await preflight(film, selected, {
  study: ['check', 'boards', 'match'].includes(action),
});
if (opts.draft || action === 'preview') {
  for (const shot of film.shots) delete shot.lens;
  for (const { shot } of cuts) delete shot.lens;
}
for (const event of diagnostics.events) console.warn('F' + event.frame, event.title, event.text);
console.log(
  film.title,
  '|',
  selected.length,
  'shots |',
  end - start,
  'frames |',
  seconds.toFixed(3),
  's |',
  width + 'x' + height,
);
if (action === 'check' || action === 'render') {
  execFileSync('ffmpeg', ['-version']);
  execFileSync('ffprobe', ['-version']);
  const streams = new Map();
  for (const { file, start, end, bed } of tracks) {
    if (!streams.has(file)) streams.set(file, probe(file, 'a'));
    const stream = streams.get(file);
    if (!stream) throw Error('No audio in ' + file);
    const gap = (end - start) / fps - Number(stream.duration);
    if (gap < -0.025) console.warn('Cue trims tail of ' + file);
    if (bed && gap > 0.025)
      console.warn(file + ' ends ' + gap.toFixed(3) + ' s before its cue ends.');
  }
}
if (action === 'check') {
  writeFileSync('out/check-' + tag + '.json', JSON.stringify(diagnostics, null, 2));
  console.table(
    cuts.map((c) => ({ id: c.shot.id, first: c.start, last: c.end - 1, beat: c.shot.beat })),
  );
  process.exit(0);
}

const audioMaster = opts.loudnorm ? (film.audioMaster ?? { lufs: -16, truePeak: -1.5 }) : film.audioMaster;
let audio =
  ['boards', 'match', 'gpu'].includes(action) || trace
    ? null
    : mix({ tracks, start, end, fps, seconds, cache, action, tag, master: audioMaster, ff });
const roots = {
  '/rapier/': 'node_modules/@dimforge/rapier3d-compat',
  '/vendor/': 'node_modules/three',
  '/src/': 'src',
  '/media/': 'media',
};
if (trace)
  Object.assign(roots, {
    '/bvh/': traceModules + 'three-mesh-bvh',
    '/tracer/': traceModules + 'three-gpu-pathtracer',
  });
const mime = {
  '.mjs': 'text/javascript',
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.m4a': 'audio/mp4',
  '.svg': 'image/svg+xml',
  '.cube': 'text/plain',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
};
const frameReceivers = new Map();
const sseClients = new Set();
let config = { film, width, height, capture, policy };

// Keep the last valid preview while an editor is replacing the manifest.
function reloadFilm() {
  const fresh = JSON.parse(readFileSync('film.json', 'utf8').replace(/^\uFEFF/, ''));
  const plan = timeline(fresh);
  for (const shot of fresh.shots) delete shot.lens;
  for (const { shot } of plan.cuts) delete shot.lens;
  const w = Number(opts.width ?? Math.min(fresh.width, 1280));
  const h = 2 * Math.round((w * fresh.height) / fresh.width / 2);
  if (h < 2) throw Error('Preview height is too small');
  const old = config.film;
  const changesMix = (f) => {
    const { tracks, frames } = timeline(f);
    return JSON.stringify([f.fps, frames, tracks, f.audioMaster]);
  };
  if (changesMix(fresh) !== changesMix(old)) {
    audio = mix({
      tracks: plan.tracks, start: 0, end: plan.frames, fps: fresh.fps,
      seconds: plan.frames / fresh.fps, cache, action, tag, ff,
      master: fresh.audioMaster ?? (opts.loudnorm ? { lufs: -16, truePeak: -1.5 } : undefined),
    });
  }
  config = { film: fresh, width: w, height: h, capture, policy };
}

function serve(req, res) {
  const reject = () => {
    res.writeHead(404);
    res.end();
  };
  try {
    const parsed = new URL(req.url, 'http://localhost');
    const path = decodeURIComponent(parsed.pathname);
    res.setHeader('Cache-Control', 'no-store');
    if (path === '/_frame' && req.method === 'POST') {
      const token = parsed.searchParams.get('token');
      const receiver = token && frameReceivers.get(token);
      if (!receiver) {
        res.writeHead(404);
        return res.end();
      }
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        receiver(Buffer.concat(chunks));
        res.writeHead(204);
        res.end();
      });
      req.on('error', () => {
        res.writeHead(500);
        res.end();
      });
      return;
    }
    if (path === '/_events' && !capture) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        Connection: 'keep-alive',
        'Cache-Control': 'no-cache',
      });
      res.write(': connected\n\n');
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }
    if (path === '/gpu') {
      res.setHeader('Content-Type', 'text/html');
      return res.end('<!doctype html><link rel="icon" href="data:,"><title>Studio GPU</title>');
    }
    if (path === '/config.json') {
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify(config));
    }
    let file;
    if (path === '/') file = trace ? 'trace/index.html' : 'index.html';
    else if (path === '/mix.m4a' && audio) file = audio;
    else {
      const prefix = Object.keys(roots).find((p) => path.startsWith(p));
      if (!prefix) return reject();
      const root = realpathSync(roots[prefix]);
      file = realpathSync(resolve(root, path.slice(prefix.length)));
      if (!file.startsWith(root + sep)) return reject();
    }
    const stat = statSync(file);
    if (!stat.isFile()) return reject();
    res.setHeader('Content-Type', mime[extname(file)] ?? 'application/octet-stream');
    res.setHeader('Accept-Ranges', 'bytes');
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    let lo = 0,
      hi = stat.size - 1;
    if (range) {
      lo = +range[1];
      hi = range[2] ? Math.min(+range[2], hi) : hi;
      if (lo > hi) {
        res.writeHead(416);
        return res.end();
      }
      res.statusCode = 206;
      res.setHeader('Content-Range', 'bytes ' + lo + '-' + hi + '/' + stat.size);
    }
    res.setHeader('Content-Length', hi - lo + 1);
    createReadStream(file, { start: lo, end: hi })
      .on('error', () => res.destroy())
      .pipe(res);
  } catch {
    reject();
  }
}

function verify(path, n, expectedCodec = codec) {
  const v = probe(path);
  const okCodec = !expectedCodec || v?.codec_name === expectedCodec;
  if (
    !okCodec ||
    v.width !== width ||
    v.height !== height ||
    (n !== null && Number(v.nb_frames) !== n) ||
    (n !== null && Math.abs(Number(v.duration) - n / fps) > 0.5 / fps)
  )
    throw Error('Unexpected video stream ' + path);
}

async function encode(cut, file, grab, spec, grabRaw) {
  const tmp = file + '.partial' + spec.ext;
  const useRaw = !!grabRaw && !graphics.length;
  const inputArgs = useRaw
    ? ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', width + 'x' + height, '-framerate', String(fps), '-i', 'pipe:0', '-vf', 'vflip']
    : ['-f', 'image2pipe', '-framerate', String(fps), '-vcodec', 'png', '-i', 'pipe:0'];
  const proc = spawn(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-y',
      ...inputArgs,
      '-an',
      ...spec.args,
      '-pix_fmt',
      spec.pixFmt,
      '-video_track_timescale',
      String(1000 * fps),
      tmp,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  );
  const done = new Promise((resolve) => {
    proc.once('error', resolve);
    proc.once('close', resolve);
  });
  proc.stdin.on('error', () => {});
  try {
    for (let f = cut.start; f < cut.end; f++) {
      const buf = useRaw ? await grabRaw(f) : await grab(f);
      await new Promise((ok, bad) => proc.stdin.write(buf, (e) => (e ? bad(e) : ok())));
      const written = f - cut.start + 1;
      if (written % fps === 0 || f + 1 === cut.end)
        console.log('Sent', written, 'of', cut.end - cut.start, 'frames to encoder');
    }
    proc.stdin.end();
    if ((await done) !== 0) throw Error('Encoder failed for ' + file);
    verify(tmp, cut.shot.frames, spec.codec);
    renameSync(tmp, file);
  } catch (e) {
    proc.kill();
    throw e;
  }
}

async function preparePage(browser, url, onError) {
  const page = await browser.newPage();
  let failure;
  page.on('pageerror', (e) => {
    failure = e;
    onError?.(e);
  });
  page.on('console', (msg) => {
    if (trace && msg.type() === 'info') console.log(msg.text());
    if (msg.type() === 'error') {
      console.error(msg.text());
      failure = Error(msg.text());
      onError?.(failure);
    }
  });
  await page.goto(url);
  await page
    .waitForFunction(() => !!window.captureFrame || !!window.failure, null, { timeout: 120000 })
    .catch((e) => {
      throw failure ?? e;
    });
  const bootFailure = await page.evaluate(() => window.failure);
  if (bootFailure) throw Error(bootFailure);
  const hasRaw = await page.evaluate(() => typeof window.captureRawFrame === 'function');
  const grab = async (index, shotId) => {
    if (failure) throw failure;
    const data = await page.evaluate(([i, id]) => window.captureFrame(i, id), [index, shotId]);
    if (failure || !data) throw failure ?? Error('No frame');
    return Buffer.from(data, 'base64');
  };
  const grabRaw = hasRaw
    ? async (index, shotId) => {
        if (failure) throw failure;
        const token = randomUUID();
        let resolveBuf;
        const received = new Promise((r) => (resolveBuf = r));
        frameReceivers.set(token, resolveBuf);
        try {
          const ok = await page.evaluate(
            ({ i, token, shotId }) => window.captureRawFrame(i, token, shotId),
            { i: index, token, shotId },
          );
          if (failure || !ok) throw failure ?? Error('Raw frame capture failed');
          return await received;
        } finally {
          frameReceivers.delete(token);
        }
      }
    : null;
  return { page, grab, grabRaw, getFailure: () => failure };
}

async function exportFilm(url) {
  const { browser, report } = await launch(policy);
  let monitor;
  try {
    if (action === 'gpu') {
      const page = await browser.newPage();
      const summary = await diagnose(page, url, policy, report);
      writeFileSync('out/gpu.json', JSON.stringify(summary, null, 2));
      return;
    }
    if (trace) {
      const page = await browser.newPage();
      let failure;
      page.on('pageerror', (e) => (failure = e));
      page.on('console', (msg) => {
        if (msg.type() === 'info') console.log(msg.text());
        if (msg.type() === 'error') {
          console.error(msg.text());
          failure = Error(msg.text());
        }
      });
      await page.setViewportSize({ width: grid.w, height: grid.h });
      await page.goto(url);
      if (policy.requireNvidia) monitor = thermalMonitor();
      const shot = selected[0].shot;
      const suffix =
        '-' +
        width +
        'x' +
        height +
        '-' +
        samples +
        'spp' +
        (grid.bounces === 3 ? '' : '-b' + grid.bounces);
      const prefix = 'out/trace-' + shot.id + '-f';
      const reports = [];
      if (monitor) await page.exposeFunction('paceTrace', () => monitor.beforeFrame());
      let saved;
      if (opts.resume) {
        await page.waitForFunction(() => typeof window.traceAdapter === 'function');
        const gpu = report(
          await page.evaluate((args) => window.traceAdapter(args), { shot, samples, grid }),
        );
        const source = await hashFiles([
          'studio.mjs',
          'film.json',
          'package-lock.json',
          'trace/package-lock.json',
          'trace/index.html',
          'src',
          'media',
        ]);
        saved = traceCheckpoint(cache + '/trace', {
          source,
          gpu,
          grid,
          samples,
          shot: shot.id,
          width,
          height,
        });
      }
      for (let local = frame; local < frame + count; local++) {
        if (local !== frame) await monitor?.beforeFrame();
        if (local !== frame && !reports.at(-1).reusable) await page.reload();
        await page.waitForFunction(() => typeof window.traceStill === 'function');
        const name = prefix + local + suffix;
        if (failure) throw failure;
        const tiles = [];
        const tileDir = grid.count > 1 ? mkdtempSync(cache + '/tiles-') : null;
        try {
          for (let tile = 0; tile < grid.count; tile++) {
            const prior = !opts.force && saved?.read(local, tile);
            if (prior) {
              writeFileSync((grid.count === 1 ? name : tileDir + '/' + tile) + '.png', prior.png);
              tiles.push({ ...prior.info, reused: true, elapsedSeconds: 0, setupSeconds: 0 });
              console.log('Resumed frame', local, 'tile', tile + 1);
              continue;
            }
            if (tile) await monitor?.beforeFrame();
            if (grid.count > 1) console.log('Frame', local, 'tile', tile + 1, 'of', grid.count);
            const data = await page.evaluate((args) => window.traceStill(args), {
              shot,
              frame: local,
              samples,
              grid,
              tile,
            });
            data.gpu = report(data.gpu);
            if (failure) throw failure;
            const png = await page.locator('canvas').screenshot({ timeout: 90000 });
            if (
              png.readUInt32BE(16) !== grid.w ||
              png.readUInt32BE(20) !== grid.h ||
              data.minimum < samples
            )
              throw Error('Incomplete path tracing proof');
            writeFileSync((grid.count === 1 ? name : tileDir + '/' + tile) + '.png', png);
            saved?.save(local, tile, png, data);
            tiles.push(data);
          }
          if (grid.count > 1) {
            ff(
              '-framerate',
              '1',
              '-start_number',
              '0',
              '-i',
              tileDir + '/%d.png',
              '-vf',
              'tile=' + grid.side + 'x' + grid.side,
              '-frames:v',
              '1',
              name + '.png',
            );
          }
        } finally {
          if (tileDir) rmSync(tileDir, { recursive: true, force: true });
        }
        const info = {
          ...tiles[0],
          reusedTiles: tiles.filter((t) => t.reused).length,
          checkpoint: saved?.key,
          grid,
          minimum: Math.min(...tiles.map((t) => t.minimum)),
          elapsedSeconds: tiles.reduce((a, t) => a + t.elapsedSeconds, 0),
          thermal: await monitor?.snapshot(),
        };
        const image = readFileSync(name + '.png');
        if (image.readUInt32BE(16) !== width || image.readUInt32BE(20) !== height)
          throw Error('Incomplete assembly');
        writeFileSync(
          name + '.json',
          JSON.stringify(
            {
              shot: shot.id,
              frame: local,
              width,
              height,
              samples,
              lighting: shot.lighting,
              ...info,
            },
            null,
            2,
          ),
        );
        if (opts.denoise)
          ff(
            '-i',
            name + '.png',
            '-vf',
            "format=yuv444p,split[raw][src];[src]nlmeans=s=2.4:p=3:r=7[clean];[clean][raw]blend=all_expr='0.82*A+0.18*B',format=rgb24",
            '-frames:v',
            '1',
            name + '-filtered.png',
          );
        if (opts.sharp)
          ff(
            '-i',
            name + (opts.denoise ? '-filtered' : '') + '.png',
            '-vf',
            'format=yuv444p,unsharp=5:5:0.58:3:3:0,format=rgb24',
            '-frames:v',
            '1',
            name + (opts.denoise ? '-filtered' : '') + '-sharp.png',
          );
        reports.push({ frame: local, ...info });
        console.log(name + '.png', info);
      }
      if (count > 1) {
        const encoder = selectEncoder(opts.encoder, reports[0].gpu, width, height, fps);
        console.log('Encoding with', encoder[1]);
        const sequence =
          prefix +
          frame +
          '-to-' +
          (frame + count - 1) +
          suffix +
          (opts.denoise ? '-filtered' : '') +
          (opts.sharp ? '-sharp' : '') +
          (opts.temporal ? '-temporal' : '');
        const tmp = sequence + '.partial.mp4';
        ff(
          '-framerate',
          String(fps),
          '-start_number',
          String(frame),
          '-i',
          prefix +
            '%d' +
            suffix +
            (opts.denoise ? '-filtered' : '') +
            (opts.sharp && !opts.temporal ? '-sharp' : '') +
            '.png',
          '-frames:v',
          String(count),
          ...filtersForTrace,
          ...encoder,
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          ...mediaMetadata,
          tmp,
        );
        verify(tmp, count, 'h264');
        renameSync(tmp, sequence + '.mp4');
        writeFileSync(
          sequence + '.json',
          JSON.stringify(
            {
              fps,
              encoder: encoder[1],
              denoise: !!opts.denoise,
              temporal: !!opts.temporal,
              sharp: !!opts.sharp,
              thermal: await monitor?.snapshot(),
              reports,
            },
            null,
            2,
          ),
        );
        console.log(sequence + '.mp4');
      }
      return;
    }

    const firstCtx = await preparePage(browser, url);
    const { page, grab } = firstCtx;
    const gpu = report(await page.evaluate(() => window.studioGpu));
    diagnostics.gpu = gpu;
    if (gpu.vendor === 'nvidia') monitor = thermalMonitor();
    console.log('Rendering on', gpu.model, gpu.api);

    if (action === 'match') {
      const final = await publishBoards('match-' + tag, async (dir) => ({
        ...(await matchLight(browser, page, selected[0], dir, async (i) => {
          await monitor?.beforeFrame();
          return grab(i, selected[0].shot.id);
        })),
        gpu,
      }));
      console.log(final + '/proposal.json');
      return;
    }
    if (action === 'boards') {
      const final = await publishBoards('boards-' + tag, async (dir) => {
        const lighting = [];
        for (const { shot, start, end } of selected) {
          for (const [label, index] of [
            ['in', start],
            ['mid', Math.floor((start + end) / 2)],
            ['out', end - 1],
          ]) {
            await monitor?.beforeFrame();
            const base = dir + '/' + shot.id + '-' + label;
            writeFileSync(base + '.png', await grab(index, shot.id));
            if (opts.exr) {
              const bytes = Buffer.from(
                await page.evaluate(() => window.captureLinear()),
                'base64',
              );
              if (bytes.length < 12 || bytes.readUInt32LE(0) !== 20000630)
                throw Error('Invalid OpenEXR output');
              writeFileSync(base + '.exr', bytes);
            }
          }
          if (shot.study) {
            for (const frame of shot.study.frames) {
              await monitor?.beforeFrame();
              writeFileSync(dir + '/' + shot.id + '-f' + frame + '.png', await grab(start + frame, shot.id));
            }
            const zones = await studySheet(browser, dir, shot);
            for (const z of zones ?? []) {
              const reason =
                Math.abs(z.medianLumaDelta) > 15
                  ? 'Brightness differs from guide'
                  : z.render.p90 >= 252
                    ? 'Check clipped highlights'
                    : z.render.p10 <= 3
                      ? 'Check crushed shadows'
                      : null;
              if (reason)
                lighting.push({
                  shot: shot.id,
                  frame: z.frame,
                  zone: z.name,
                  reason,
                  delta: z.medianLumaDelta,
                });
            }
          }
        }
        await sheets(browser, dir, film, selected);
        for (const concern of lighting) console.warn(concern);
        diagnostics.thermal = await monitor?.snapshot();
        return { lighting, diagnostics };
      });
      console.log(final);
      return;
    }

    const spec = encoderSpec(opts.encoder, gpu, width, height, fps, { codec, bitDepth });
    diagnostics.encoder = spec.args[1];
    diagnostics.codec = spec.codec;
    diagnostics.bitDepth = spec.codec === 'prores' ? 10 : bitDepth;
    console.log('Encoding with', spec.args[1], '(' + spec.pixFmt + ')');
    const common = await hashFiles([
      'studio.mjs',
      'index.html',
      'package-lock.json',
      'src/player.js',
      'src/timeline.js',
      'src/measure.js',
      'src/shared',
      'media',
    ]);
    const stages = new Map(),
      entries = [];
    for (const cut of selected) {
      const { shot } = cut;
      if (!stages.has(shot.stage)) stages.set(shot.stage, await hashFiles([stageFile(shot.stage)]));
      const key = createHash('sha256')
        .update(
          JSON.stringify([
            common,
            stages.get(shot.stage),
            shot,
            graphics
              .filter((g) => g.start < cut.end && g.end > cut.start)
              .map((g) => ({ ...g, start: g.start - cut.start, end: g.end - cut.start })),
            width,
            height,
            fps,
            film.seed,
            browser.version(),
            gpu,
            spec,
          ]),
        )
        .digest('hex')
        .slice(0, 20);
      const name = shot.id + '-' + key + spec.ext,
        file = cache + '/' + name;
      entries.push({ cut, name, file });
    }

    const missing = entries.filter((e) => {
      if (!opts.force && existsSync(e.file)) {
        verify(e.file, e.cut.shot.frames, spec.codec);
        console.log('Reused', e.cut.shot.id);
        return false;
      }
      return true;
    });

    if (missing.length) {
      const workerCount = Math.min(jobs, missing.length);
      const workers = [firstCtx];
      for (let w = 1; w < workerCount; w++) workers.push(await preparePage(browser, url));
      let next = 0;
      await Promise.all(
        workers.map(async (ctx) => {
          while (true) {
            const idx = next++;
            if (idx >= missing.length) break;
            const { cut, file } = missing[idx];
            console.log('Rendering', cut.shot.id, cut.shot.frames, 'frames');
            await encode(
              cut,
              file,
              async (i) => {
                await monitor?.beforeFrame();
                return ctx.grab(i, cut.shot.id);
              },
              spec,
              ctx.grabRaw
                ? async (i) => {
                    await monitor?.beforeFrame();
                    return ctx.grabRaw(i, cut.shot.id);
                  }
                : null,
            );
          }
        }),
      );
    }

    const hasTransitions = selected.some((c, i) => i > 0 && c.shot.transition);
    const output = 'out/' + tag;
    const outFile = output + spec.ext;
    const partial = output + '.partial' + spec.ext;
    const expectedTotal = end - start;

    if (hasTransitions) {
      const inputs = [];
      for (const e of entries) inputs.push('-i', e.file);
      ff(
        ...inputs,
        ...(audio ? ['-i', audio] : []),
        '-filter_complex',
        transitionGraph(selected, fps),
        '-map',
        '[vout]',
        ...(audio ? ['-map', entries.length + ':a', '-c:a', 'copy'] : []),
        ...spec.args,
        '-pix_fmt',
        spec.pixFmt,
        '-movflags',
        '+faststart',
        ...mediaMetadata,
        partial,
      );
    } else {
      const manifest = cache + '/' + tag + '.ffconcat';
      writeFileSync(manifest, entries.map((e) => 'file ' + e.name).join('\n') + '\n');
      ff(
        '-f',
        'concat',
        '-safe',
        '1',
        '-i',
        manifest,
        ...(audio ? ['-i', audio, '-map', '0:v', '-map', '1:a'] : ['-map', '0:v']),
        '-c',
        'copy',
        '-movflags',
        '+faststart',
        ...mediaMetadata,
        partial,
      );
    }
    verify(partial, expectedTotal, spec.codec);
    if (audio && !probe(partial, 'a')) throw Error('Audio missing');
    renameSync(partial, outFile);
    diagnostics.thermal = await monitor?.snapshot();
    writeFileSync(
      output + '.quality.json',
      JSON.stringify({ ...diagnostics, sha256: await digest(outFile) }, null, 2),
    );
    const srt = subtitles(subs, fps, start, end);
    if (srt) writeFileSync(output + '.srt', srt);
    else rmSync(output + '.srt', { force: true });
    console.log(outFile);
  } finally {
    monitor?.close();
    await browser.close();
  }
}

async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

const server = createServer(serve);
await new Promise((ok, bad) =>
  server.once('error', bad).listen(Number(opts.port ?? 0), '127.0.0.1', ok),
);
const url = 'http://127.0.0.1:' + server.address().port;
if (!capture) {
  const watchers = [];
  let timer;
  let filmChanged = false;
  const broadcast = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (filmChanged) {
        try {
          reloadFilm();
          filmChanged = false;
        } catch (e) {
          console.warn('Keeping previous preview:', e.message);
          return;
        }
      }
      for (const client of sseClients) {
        try {
          client.write('data: reload\n\n');
        } catch {
          sseClients.delete(client);
        }
      }
    }, 150);
  };
  try {
    watchers.push(watch('.', (_, name) => {
      if (name === 'film.json') {
        filmChanged = true;
        broadcast();
      }
    }));
    if (existsSync('src')) watchers.push(watch('src', { recursive: true }, broadcast));
  } catch {
    /* Non-fatal if platform watcher is unavailable. */
  }
  console.log('Open', url, '• Ctrl+C to stop (hot reload enabled)');
  if (!opts['serve-only'] && (policy.requireNvidia || policy.mode === 'software')) {
    const { browser, report } = await launch(policy, false);
    try {
      const page = await browser.newPage();
      await page.goto(url);
      await page.waitForFunction(() => window.studioGpu || window.failure);
      const { identity, error } = await page.evaluate(() => ({
        identity: window.studioGpu,
        error: window.failure,
      }));
      if (error) throw Error(error);
      console.log('Preview on', report(identity).model);
      await new Promise((resolve) => {
        page.once('close', resolve);
        browser.once('disconnected', resolve);
      });
    } finally {
      for (const w of watchers) w.close();
      await browser.close();
      server.closeAllConnections();
      server.close();
    }
  }
} else
  try {
    await exportFilm(url);
  } finally {
    server.closeAllConnections();
    server.close();
  }
