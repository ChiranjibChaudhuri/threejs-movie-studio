import { createHash } from 'node:crypto';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve, join } from 'node:path';
import {
  writeFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  mkdtempSync,
  unlinkSync,
  renameSync,
} from 'node:fs';
import { parseArgs } from 'node:util';
import { worldPacket } from './export.mjs';
import { timeline } from '../src/timeline.js';
import { preflight } from '../quality.mjs';
import { selectEncoder } from '../gpu.mjs';
import { mix } from '../mix.mjs';

const { values: opt } = parseArgs({
  options: {
    ...Object.fromEntries(
      [
        'shot',
        'frame',
        'frames',
        'count',
        'width',
        'samples',
        'bounces',
        'device',
        'blender',
        'encoder',
        'shutter-samples',
      ].map((k) => [k, { type: 'string' }]),
    ),
    exr: { type: 'boolean' },
    raw: { type: 'boolean' },
  },
});
const film = JSON.parse(readFileSync('film.json', 'utf8').replace(/^\uFEFF/, ''));
const { cuts, tracks } = timeline(film);
const cut = opt.shot
  ? cuts.find((c) => c.shot.id === opt.shot)
  : cuts.length === 1
    ? cuts[0]
    : null;
if (!cut) throw Error('Select one existing --shot ID for Cycles.');
const { shot } = cut;
function int(k, value, min, max) {
  const v = Number(opt[k] ?? value);
  if (!Number.isSafeInteger(v) || v < min || v > max)
    throw Error('Invalid --' + k + ' (expected ' + min + ' to ' + max + ')');
  return v;
}
if (
  opt.frames !== undefined &&
  (opt.frame !== undefined || opt.count !== undefined || !/^\d+(,\d+)*$/.test(opt.frames))
)
  throw Error('Use --frames 0,12,24 or a contiguous --frame and --count range');
const stills = opt.frames?.split(',').map(Number);
if (
  stills &&
  (stills.some((n) => !Number.isSafeInteger(n) || n >= shot.frames) ||
    new Set(stills).size !== stills.length)
)
  throw Error('Choose distinct frame numbers within this shot');
const frame = stills?.[0] ?? int('frame', 0, 0, shot.frames - 1);
const count = stills?.length ?? int('count', 1, 1, shot.frames - frame);
const width = int('width', 960, 16, 16384),
  height = Math.round((width * film.height) / film.width / 2) * 2;
if (width % 2 || height < 2 || height > 16384) throw Error('Choose even output dimensions');
const samples = int('samples', 16, 1, 4096),
  bounces = int('bounces', 4, 1, 32),
  temporal = int('shutter-samples', 1, 1, 16);
const device = opt.device ?? 'OPTIX';
if (!['OPTIX', 'CPU'].includes(device)) throw Error('Choose OPTIX or explicit CPU');
if (!['auto', 'nvenc', 'x264'].includes(opt.encoder ?? 'auto')) throw Error('Invalid encoder');
const { buildWorld } = await import(pathToFileURL(resolve('src/stages', shot.stage + '.js')));
if (!buildWorld)
  throw Error(
    'Stage ' + shot.stage + ' has no buildWorld(). Start with --alpine or supply a daylight stage.',
  );
const diagnostics = await preflight(film, [cut]);
const win = join(process.env.ProgramFiles ?? '', 'Blender Foundation');
function binary() {
  if (opt.blender || process.env.BLENDER_BIN) return opt.blender || process.env.BLENDER_BIN;
  if (process.platform === 'win32' && existsSync(win)) {
    const found = readdirSync(win)
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
      .map((d) => join(win, d, 'blender.exe'))
      .find(existsSync);
    if (found) return found;
  }
  return 'blender';
}
const name =
  'cycles-' +
  shot.id +
  '-f' +
  frame +
  '-' +
  count +
  'x' +
  width +
  'x' +
  height +
  '-' +
  samples +
  'spp-' +
  temporal +
  't-' +
  bounces +
  'b-' +
  device +
  (opt.raw ? '-raw' : '');
const parent = resolve('out');
mkdirSync(parent, { recursive: true });
const folder = mkdtempSync(join(parent, name + '-'));
const stage = await buildWorld({ width, height, shot, seed: film.seed, fps: film.fps });
const frames = stills ?? Array.from({ length: count }, (_, i) => frame + i);
const packet = worldPacket(
  stage,
  film,
  shot,
  { width, height, samples, device, bounces, temporal, exr: !!opt.exr, raw: !!opt.raw },
  frames,
  folder,
);
console.log(
  'Cycles',
  folder,
  packet.records.length,
  'meshes',
  packet.poses.length,
  'camera samples',
);
const proc = spawnSync(
  binary(),
  [
    '--background',
    '--factory-startup',
    '--disable-autoexec',
    '--python-exit-code',
    '1',
    '--python',
    fileURLToPath(new URL('./render.py', import.meta.url)),
    '--',
    folder,
  ],
  { windowsHide: true, stdio: 'inherit' },
);
if (proc.error) throw proc.error;
if (proc.status !== 0) throw Error('Cycles failed. See Blender diagnostics above.');
const report = JSON.parse(readFileSync(join(folder, 'report.json')));
if (report.frames.length !== count || report.device !== device)
  throw Error('Incomplete or unexpected Cycles render');
for (const k of ['world.bin', 'world.json']) unlinkSync(join(folder, k));
const ff = (...args) =>
  execFileSync('ffmpeg', ['-nostdin', '-loglevel', 'error', '-y', ...args], { windowsHide: true });
if (count > 1 && !stills) {
  const start = cut.start + frame,
    end = start + count,
    fps = film.fps;
  mkdirSync(join(folder, 'audio'), { recursive: true });
  const audio = mix({
    tracks,
    start,
    end,
    fps,
    seconds: count / fps,
    cache: join(folder, 'audio'),
    tag: 'audio',
    action: 'cycles',
    ff,
  });
  const codec = selectEncoder(
    opt.encoder ?? 'auto',
    { vendor: device === 'OPTIX' ? 'nvidia' : 'cpu' },
    width,
    height,
    fps,
  );
  const target = join(folder, 'movie.mp4');
  ff(
    '-framerate',
    String(fps),
    '-start_number',
    String(frame),
    '-i',
    join(folder, '%06d.png'),
    ...(audio ? ['-i', audio, '-c:a', 'copy'] : []),
    ...codec,
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    target + '.partial.mp4',
  );
  const meta = JSON.parse(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_streams',
      '-of',
      'json',
      target + '.partial.mp4',
    ]),
  );
  const video = meta.streams.find((s) => s.codec_type === 'video');
  if (
    +video.nb_frames !== count ||
    video.width !== width ||
    video.height !== height ||
    (audio && !meta.streams.some((s) => s.codec_type === 'audio'))
  )
    throw Error('Invalid Cycles encode');
  renameSync(target + '.partial.mp4', target);
  report.encoder = codec[1];
  const sidecar = {
    ...diagnostics,
    gpu: { api: 'Cycles ' + device, model: report.gpu },
    encoder: codec[1],
    events: diagnostics.events
      .filter((e) => e.frame >= start && e.frame < end)
      .map((e) => ({ ...e, frame: e.frame - start })),
    sha256: createHash('sha256').update(readFileSync(target)).digest('hex'),
  };
  const auditFilm = {
    title: film.title,
    seed: film.seed,
    fps,
    width,
    height,
    shots: [{ ...shot, frames: count, offset: (shot.offset ?? 0) + frame }],
    audio: audio ? [{ file: 'audio/cycles-mix-audio.m4a' }] : [],
  };
  writeFileSync(join(folder, 'review-film.json'), JSON.stringify(auditFilm, null, 2));
  writeFileSync(join(folder, 'movie.quality.json'), JSON.stringify(sidecar, null, 2));
  console.log(target);
  console.log(
    'Check with node review.mjs "' + target + '" --film "' + join(folder, 'review-film.json') + '"',
  );
}
writeFileSync(
  join(folder, 'quality.json'),
  JSON.stringify(
    {
      ...diagnostics,
      ...report,
      shot: shot.id,
      frame,
      count,
      samples,
      bounces,
      temporal,
      width,
      height,
    },
    null,
    2,
  ),
);
