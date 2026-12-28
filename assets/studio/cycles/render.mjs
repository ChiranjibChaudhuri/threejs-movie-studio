import { createHash } from 'node:crypto';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve, join, dirname } from 'node:path';
import {
  writeFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  mkdtempSync,
  unlinkSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { parseArgs } from 'node:util';
import { worldPacket } from './export.mjs';
import { timeline, subtitles } from '../src/timeline.js';
import { preflight } from '../quality.mjs';
import { selectEncoder } from '../gpu.mjs';
import { mix, transitionGraph } from '../mix.mjs';
import { hashFiles } from '../checkpoint.mjs';

process.chdir(resolve(dirname(fileURLToPath(import.meta.url)), '..'));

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
    resume: { type: 'boolean' },
    aov: { type: 'boolean' },
  },
});
const film = JSON.parse(readFileSync('film.json', 'utf8').replace(/^\uFEFF/, ''));
const { cuts, tracks, subs } = timeline(film);

function int(k, value, min, max) {
  const v = Number(opt[k] ?? value);
  if (!Number.isSafeInteger(v) || v < min || v > max)
    throw Error('Invalid --' + k + ' (expected ' + min + ' to ' + max + ')');
  return v;
}
const multiShot =
  !opt.shot && opt.frame === undefined && opt.frames === undefined && opt.count === undefined && cuts.length > 1;
const selectedCuts = multiShot
  ? cuts
  : [
      opt.shot
        ? cuts.find((c) => c.shot.id === opt.shot)
        : cuts.length === 1
          ? cuts[0]
          : null,
    ].filter(Boolean);
if (!selectedCuts.length) throw Error('Select one existing --shot ID for Cycles.');

const width = int('width', 960, 16, 16384),
  height = Math.round((width * film.height) / film.width / 2) * 2;
if (width % 2 || height < 2 || height > 16384) throw Error('Choose even output dimensions');
const samples = int('samples', 16, 1, 4096),
  bounces = int('bounces', 4, 1, 32),
  temporal = int('shutter-samples', 1, 1, 16);
const device = opt.device ?? 'OPTIX';
if (!['OPTIX', 'CPU'].includes(device)) throw Error('Choose OPTIX or explicit CPU');
if (!['auto', 'nvenc', 'x264'].includes(opt.encoder ?? 'auto')) throw Error('Invalid encoder');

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
const ff = (...args) =>
  execFileSync('ffmpeg', ['-nostdin', '-loglevel', 'error', '-y', ...args], { windowsHide: true });

async function renderCut(cut, customFrames, folder) {
  const { shot } = cut;
  if (temporal > 1 && !(shot.lens?.shutter > 0))
    throw Error('Set a positive shot.lens.shutter in film.json when using --shutter-samples > 1.');
  const { buildWorld } = await import(pathToFileURL(resolve('src/stages', shot.stage + '.js')));
  if (!buildWorld)
    throw Error(
      'Stage ' + shot.stage + ' has no buildWorld(). Supply a buildWorld() export for Cycles.',
    );
  const diagnostics = await preflight(film, [cut]);
  const missing = opt.resume
    ? customFrames.filter((f) => {
        const stem = join(folder, String(f).padStart(6, '0'));
        return !(
          existsSync(stem + '.png') &&
          (!opt.exr || existsSync(stem + '.exr')) &&
          (!opt.aov || existsSync(stem + '-passes.exr'))
        );
      })
    : customFrames;

  let report = { blender: 'resumed', gpu: device, device, frames: [] };
  if (missing.length) {
    const stage = await buildWorld({ width, height, shot, seed: film.seed, fps: film.fps });
    const packet = worldPacket(
      stage,
      film,
      shot,
      {
        width,
        height,
        samples,
        device,
        bounces,
        temporal,
        exr: !!opt.exr,
        raw: !!opt.raw,
        aov: !!opt.aov,
      },
      missing,
      folder,
    );
    console.log(
      'Cycles',
      shot.id,
      folder,
      packet.records.length,
      'meshes',
      packet.poses.length,
      'camera samples',
      opt.resume ? `(${missing.length}/${customFrames.length} missing)` : '',
    );
    try {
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
      report = JSON.parse(readFileSync(join(folder, 'report.json')));
      if (report.frames.length !== missing.length || report.device !== device)
        throw Error('Incomplete or unexpected Cycles render');
      unlinkSync(join(folder, 'world.json'));
    } finally {
      rmSync(join(folder, 'world.bin'), { force: true });
    }
  } else {
    console.log('Cycles resumed — all', customFrames.length, 'frames already present in', folder);
  }
  return { diagnostics, report };
}

const parent = resolve('out');
mkdirSync(parent, { recursive: true });

// A changed rig, shader, texture or renderer invalidates previously rendered poses.
const source = opt.resume
  ? await hashFiles(['src', 'media', 'cycles/export.mjs', 'cycles/render.py',
      'cycles/render.mjs', 'package-lock.json'])
  : null;

if (multiShot) {
  const key = createHash('sha256')
    .update(JSON.stringify({ source, film, width, height, samples, bounces, temporal, device, raw: !!opt.raw, exr: !!opt.exr, aov: !!opt.aov }))
    .digest('hex')
    .slice(0, 12);
  const folder = opt.resume
    ? join(parent, 'cycles-film-' + key)
    : mkdtempSync(join(parent, 'cycles-film-'));
  mkdirSync(folder, { recursive: true });
  const shotFiles = [];
  const codec = selectEncoder(
    opt.encoder ?? 'auto',
    { vendor: device === 'OPTIX' ? 'nvidia' : 'cpu' },
    width,
    height,
    film.fps,
  );
  for (const cut of selectedCuts) {
    const sub = join(folder, cut.shot.id);
    mkdirSync(sub, { recursive: true });
    const frames = Array.from({ length: cut.shot.frames }, (_, i) => i);
    await renderCut(cut, frames, sub);
    const shotMp4 = join(folder, cut.shot.id + '.mp4');
    ff(
      '-framerate',
      String(film.fps),
      '-start_number',
      '0',
      '-i',
      join(sub, '%06d.png'),
      ...codec,
      '-pix_fmt',
      'yuv420p',
      shotMp4,
    );
    shotFiles.push(shotMp4);
  }
  mkdirSync(join(folder, 'audio'), { recursive: true });
  const totalFrames = selectedCuts.at(-1).end;
  const audio = mix({
    tracks,
    start: 0,
    end: totalFrames,
    fps: film.fps,
    seconds: totalFrames / film.fps,
    cache: join(folder, 'audio'),
    tag: 'audio',
    action: 'cycles',
    master: film.audioMaster,
    ff,
  });
  const target = join(folder, 'movie.mp4');
  const partial = target + '.partial.mp4';
  if (selectedCuts.some((c) => c.shot.transition)) {
    ff(
      ...shotFiles.flatMap((file) => ['-i', file]),
      ...(audio ? ['-i', audio] : []),
      '-filter_complex', transitionGraph(selectedCuts, film.fps), '-map', '[vout]',
      ...(audio ? ['-map', shotFiles.length + ':a', '-c:a', 'copy'] : []),
      ...codec, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', partial,
    );
  } else {
    const concatFile = join(folder, 'shots.ffconcat');
    writeFileSync(concatFile, selectedCuts.map(({ shot }) => 'file ' + shot.id + '.mp4\n').join(''));
    ff(
      '-f', 'concat', '-safe', '1', '-i', concatFile,
      ...(audio ? ['-i', audio, '-map', '0:v', '-map', '1:a'] : ['-map', '0:v']),
      '-c', 'copy', '-movflags', '+faststart', partial,
    );
  }
  const frames = execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=nb_frames',
    '-of', 'csv=p=0', partial,
  ]);
  if (Number(frames) !== totalFrames) throw Error('Invalid Cycles edit length');
  renameSync(partial, target);
  const captions = subtitles(subs, film.fps, 0, totalFrames);
  if (captions) writeFileSync(join(folder, 'movie.srt'), captions);
  console.log(target);
} else {
  const cut = selectedCuts[0];
  const { shot } = cut;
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
  const frames = stills ?? Array.from({ length: count }, (_, i) => frame + i);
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
  const resumeKey = createHash('sha256')
    .update(JSON.stringify({ source, name, film, shot, frames, exr: !!opt.exr, aov: !!opt.aov }))
    .digest('hex')
    .slice(0, 10);
  const folder = opt.resume
    ? join(parent, name + '-r-' + resumeKey)
    : mkdtempSync(join(parent, name + '-'));
  mkdirSync(folder, { recursive: true });
  const { diagnostics, report } = await renderCut(cut, frames, folder);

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
      master: film.audioMaster,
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
      shots: [{ ...shot, transition: undefined, frames: count, offset: (shot.offset ?? 0) + frame }],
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
}
