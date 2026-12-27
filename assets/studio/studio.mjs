import { traceCheckpoint, sequenceFilters } from './checkpoint.mjs';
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
  readdirSync,
  renameSync,
  realpathSync,
  rmSync,
} from 'node:fs';
import { resolve, extname, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { launch, selectGpu, diagnose, selectEncoder } from './gpu.mjs';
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
    'serve-only': { type: 'boolean' },
    draft: { type: 'boolean' },
    port: { type: 'string' },
  },
});
const trace = action === 'trace';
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
    'Usage: node studio.mjs gpu|check|preview|boards|match|render [--width 960] [--shot ID] [--draft] [--force] [--software] or trace --shot ID --frame 0 [--samples 64] [--count 3] [--denoise] [--tiles 2] [--bounces 3] [--sharp] [--resume] [--temporal]. GPU selection: --gpu auto|nvidia|default|software',
  );
const film = JSON.parse(readFileSync('film.json', 'utf8').replace(/^\uFEFF/, ''));
if (opts.draft && trace) throw Error('Draft is only for WebGL');
const { cuts, tracks, subs } = timeline(film);
const { fps } = film;
const selected = opts.shot ? cuts.filter((c) => c.shot.id === opts.shot) : cuts;
if (!selected.length) throw Error('Unknown shot ' + opts.shot);
if (
  action === 'match' &&
  (selected.length !== 1 ||
    selected[0].shot.stage !== 'portrait' ||
    !selected[0].shot.study?.zones?.length)
)
  throw Error('Select one portrait shot with reference zones for match');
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
      throw Error('Install optional path tracing tools with npm --prefix ./trace ci --ignore-scripts');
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
  (opts.shot ? 'shot-' + opts.shot : 'film') + '-' + width + 'x' + height + (opts.draft ? '-draft' : '');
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
if (opts.draft || action === 'preview') for (const shot of film.shots) delete shot.lens;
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
    if (bed && gap > 0.025) console.warn(file + ' ends ' + gap.toFixed(3) + ' s before its cue ends.');
  }
}
if (action === 'check') {
  writeFileSync('out/check-' + tag + '.json', JSON.stringify(diagnostics, null, 2));
  console.table(
    cuts.map((c) => ({ id: c.shot.id, first: c.start, last: c.end - 1, beat: c.shot.beat })),
  );
  process.exit(0);
}

// Build one audio pass for playback or the selected edit. Trim overlap at both ends.
function mix() {
  const rows = tracks.filter((t) => t.end > start && t.start < end);
  if (!rows.length) return null;
  const args = [],
    filters = [];
  rows.forEach((c, i) => {
    args.push('-i', c.file);
    const skip = Math.max(0, start - c.start) / fps;
    const len = (Math.min(end, c.end) - Math.max(start, c.start)) / fps;
    const delay = Math.round((48000 * Math.max(0, c.start - start)) / fps);
    filters.push(
      '[' +
        i +
        ':a:0]atrim=start=' +
        skip +
        ':duration=' +
        len +
        ',asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,volume=' +
        (c.gainDb ?? 0) +
        'dB,adelay=' +
        delay +
        'S:all=1[a' +
        i +
        ']',
    );
  });
  filters.push(
    rows.map((_, i) => '[a' + i + ']').join('') +
      'amix=inputs=' +
      rows.length +
      ':normalize=0,apad,atrim=duration=' +
      seconds +
      ',alimiter=limit=0.94:latency=1[mix]',
  );
  const file = cache + '/' + action + '-mix-' + tag + '.m4a';
  ff(
    ...args,
    '-filter_complex',
    filters.join(';'),
    '-map',
    '[mix]',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '48000',
    '-movflags',
    '+faststart',
    file,
  );
  return file;
}
const audio = ['boards', 'match', 'gpu'].includes(action) || trace ? null : mix();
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
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.m4a': 'audio/mp4',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};
function serve(req, res) {
  const reject = () => {
    res.writeHead(404);
    res.end();
  };
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    res.setHeader('Cache-Control', 'no-store');
    if (path === '/gpu') {
      res.setHeader('Content-Type', 'text/html');
      return res.end('<!doctype html><link rel="icon" href="data:,"><title>Studio GPU</title>');
    }
    if (path === '/config.json') {
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ film, width, height, capture, policy }));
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

async function hashFiles(names) {
  const hash = createHash('sha256');
  async function add(path) {
    if (!existsSync(path)) return;
    if (statSync(path).isDirectory()) {
      for (const f of readdirSync(path).sort()) await add(path + '/' + f);
    } else {
      hash.update(path + '\0');
      for await (const chunk of createReadStream(path)) hash.update(chunk);
    }
  }
  for (const f of names) await add(f);
  return hash.digest('hex');
}

function verify(path, n) {
  const v = probe(path);
  if (
    v?.codec_name !== 'h264' ||
    v.width !== width ||
    v.height !== height ||
    Number(v.nb_frames) !== n ||
    Math.abs(Number(v.duration) - n / fps) > 0.5 / fps
  )
    throw Error('Unexpected video stream ' + path);
}
async function encode(cut, file, grab, encoder) {
  const tmp = file + '.partial.mp4';
  const proc = spawn(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'image2pipe',
      '-framerate',
      String(fps),
      '-vcodec',
      'png',
      '-i',
      'pipe:0',
      '-an',
      ...encoder,
      '-pix_fmt',
      'yuv420p',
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
      const png = await grab(f);
      await new Promise((ok, bad) => proc.stdin.write(png, (e) => (e ? bad(e) : ok())));
      const written = f - cut.start + 1;
      if (written % fps === 0 || f + 1 === cut.end)
        console.log('Sent', written, 'of', cut.end - cut.start, 'frames to encoder');
    }
    proc.stdin.end();
    if ((await done) !== 0) throw Error('Encoder failed for ' + file);
    verify(tmp, cut.shot.frames);
    renameSync(tmp, file);
  } catch (e) {
    proc.kill();
    throw e;
  }
}

async function exportFilm(url) {
  const { browser, report } = await launch(policy);
  let monitor;
  try {
    const page = await browser.newPage();
    if (action === 'gpu') {
      const summary = await diagnose(page, url, policy, report);
      writeFileSync('out/gpu.json', JSON.stringify(summary, null, 2));
      return;
    }
    let failure;
    page.on('pageerror', (e) => (failure = e));
    page.on('console', (msg) => {
      if (trace && msg.type() === 'info') console.log(msg.text());
      if (msg.type() === 'error') {
        console.error(msg.text());
        failure = Error(msg.text());
      }
    });
    if (trace) await page.setViewportSize({ width: grid.w, height: grid.h });
    await page.goto(url);
    if (trace) {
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
        // Custom stages without a pose callback use a fresh context per frame.
        if (local !== frame && !reports.at(-1).reusable) await page.reload();
        await page.waitForFunction(() => typeof window.traceStill === 'function');
        const name = prefix + local + suffix;
        if (failure) throw failure;
        const tiles = [];
        const tileDir = grid.count > 1 ? mkdtempSync(cache + '/tiles-') : null;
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
          rmSync(tileDir, { recursive: true, force: true });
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
            { shot: shot.id, frame: local, width, height, samples, lighting: shot.lighting, ...info },
            null,
            2,
          ),
        );
        if (opts.denoise)
          ff(
            '-i',
            name + '.png',
            '-vf',
            // Return a little raw detail to avoid erasing the iris, pores and hairline.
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
          tmp,
        );
        verify(tmp, count);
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
    // Cold UHD WebGL contexts can take longer to initialise after a heavy trace.
    await page
      .waitForFunction(() => !!window.captureFrame || !!window.failure, null, { timeout: 120000 })
      .catch((e) => {
        throw failure ?? e;
      });
    const bootFailure = await page.evaluate(() => window.failure);
    if (bootFailure) throw Error(bootFailure);
    const grab = async (index) => {
      await monitor?.beforeFrame();
      if (failure) throw failure;
      const data = await page.evaluate((i) => window.captureFrame(i), index);
      if (failure || !data) throw failure ?? Error('No frame');
      return Buffer.from(data, 'base64');
    };
    if (failure) throw failure;
    const gpu = report(await page.evaluate(() => window.studioGpu));
    diagnostics.gpu = gpu;
    if (gpu.vendor === 'nvidia') monitor = thermalMonitor();
    console.log('Rendering on', gpu.model, gpu.api);
    if (action === 'match') {
      const final = await publishBoards('match-' + tag, async (dir) => ({
        ...(await matchLight(browser, page, selected[0], dir, grab)),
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
            writeFileSync(dir + '/' + shot.id + '-' + label + '.png', await grab(index));
          }
          if (shot.study) {
            for (const frame of shot.study.frames)
              writeFileSync(dir + '/' + shot.id + '-f' + frame + '.png', await grab(start + frame));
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
    const encoder = selectEncoder(opts.encoder, gpu, width, height, fps);
    diagnostics.encoder = encoder[1];
    console.log('Encoding with', encoder[1]);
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
      list = [];
    for (const cut of selected) {
      const { shot } = cut;
      if (!stages.has(shot.stage)) stages.set(shot.stage, await hashFiles([stageFile(shot.stage)]));
      const key = createHash('sha256')
        .update(
          JSON.stringify([
            common,
            stages.get(shot.stage),
            shot,
            width,
            height,
            fps,
            film.seed,
            browser.version(),
            gpu,
            encoder,
          ]),
        )
        .digest('hex')
        .slice(0, 20);
      const name = shot.id + '-' + key + '.mp4',
        file = cache + '/' + name;
      if (!opts.force && existsSync(file)) {
        verify(file, shot.frames);
        console.log('Reused', shot.id);
      } else {
        console.log('Rendering', shot.id, shot.frames, 'frames');
        await encode(cut, file, grab, encoder);
      }
      list.push('file ' + name);
    }
    const manifest = cache + '/' + tag + '.ffconcat';
    writeFileSync(manifest, list.join('\n') + '\n');
    const output = 'out/' + tag;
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
      output + '.partial.mp4',
    );
    verify(output + '.partial.mp4', end - start);
    if (audio && !probe(output + '.partial.mp4', 'a')) throw Error('Audio missing');
    renameSync(output + '.partial.mp4', output + '.mp4');
    diagnostics.thermal = await monitor?.snapshot();
    writeFileSync(
      output + '.quality.json',
      JSON.stringify({ ...diagnostics, sha256: await digest(output + '.mp4') }, null, 2),
    );
    const srt = subtitles(subs, fps, start, end);
    if (srt) writeFileSync(output + '.srt', srt);
    else rmSync(output + '.srt', { force: true });
    console.log(output + '.mp4');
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
  console.log('Open', url, '• Ctrl+C to stop');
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
