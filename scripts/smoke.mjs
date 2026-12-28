// Creates a temporary project only. No project passed by a caller is rewritten.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [, , variant, mode] = process.argv;
if (
  !['default', 'portrait', 'performer', 'dispatch', 'alpine', 'duel'].includes(variant) ||
  (mode !== undefined && mode !== '--gpu')
)
  throw Error('Use smoke.mjs default|portrait|performer|dispatch|alpine|duel [--gpu]');
const performer = variant === 'performer';
const dispatch = variant === 'dispatch';
const duel = variant === 'duel';
const alpine = variant === 'alpine';
const portrait = variant === 'portrait';
const cwd = join(mkdtempSync(join(tmpdir(), 'studio-ci-')), 'Movie');
const run = (...args) => execFileSync(process.execPath, args, { cwd, stdio: 'inherit' });
const npm = (...args) =>
  execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
const createScript = fileURLToPath(new URL('create.mjs', import.meta.url));
assert.throws(
  () =>
    execFileSync(
      process.execPath,
      [createScript, fileURLToPath(new URL('../should-fail', import.meta.url))],
      { stdio: 'pipe' },
    ),
  /outside the installed skill/,
);
execFileSync(
  process.execPath,
  [
    createScript,
    cwd,
    ...(duel || alpine || portrait || performer || dispatch ? ['--' + variant] : []),
  ],
  { stdio: 'inherit' },
);
for (const name of ['LICENSE', 'NOTICES.md']) {
  assert.deepEqual(
    readFileSync(join(cwd, name)),
    readFileSync(new URL('../' + name, import.meta.url)),
  );
}
if (portrait) {
  assert.deepEqual(
    readFileSync(join(cwd, 'reference/Avatar-license.md')),
    readFileSync(new URL('../assets/portrait/reference/Avatar-license.md', import.meta.url)),
  );
}
const install = ['ci', '--ignore-scripts', '--no-audit', '--no-fund'];
npm(...install);
npm('test');
if (duel) {
  npm('run', 'script', '--', '--file', 'brief.md');
  npm('run', 'script:check');
  assert.ok(existsSync(join(cwd, 'out', 'screenplay.md')));
}
run('studio.mjs', 'check');
const load = (file) => JSON.parse(readFileSync(join(cwd, file), 'utf8'));
const config = load('film.json');
const save = () => writeFileSync(join(cwd, 'film.json'), JSON.stringify(config));
const { shots } = config,
  first = shots[0];
const width = ['--width', '320'];
if (mode === '--gpu') run('studio.mjs', 'gpu');
if (portrait) {
  assert.equal(load('out/check-film-1920x1080.json').shots.Doorway.limitedFrames, 0);
  first.human = { ...first.human, faces: ['media/rin.json'] };
  const mood = first.performance.beats[0].mood;
  first.performance.beats[0].mood = 'concerned';
  save();
  assert.throws(
    () => execFileSync(process.execPath, ['studio.mjs', 'check'], { cwd, stdio: 'pipe' }),
    /Doorway.*beats/,
  );
  first.performance.beats[0].mood = mood;
  save();
  npm('--prefix', 'trace', ...install);
  if (mode === '--gpu')
    run(
      'studio.mjs',
      'trace',
      ...width,
      '--frame',
      '52',
      '--count',
      '3',
      '--samples',
      '8',
      '--denoise',
    );
}
if (performer) {
  npm('--prefix', 'forge', ...install);
  run('--test', 'forge/forge.test.mjs');
  const data = load('out/check-film-3840x2160.json').shots.Catch;
  assert.ok(data.contactError < 0.001 && data.footDrift < 0.001);
  if (mode === '--gpu') {
    npm('--prefix', 'trace', ...install);
    run(
      'studio.mjs',
      'trace',
      ...width,
      '--frame',
      '25',
      '--count',
      '2',
      '--samples',
      '4',
      '--tiles',
      '2',
      '--sharp',
    );
  }
  if (mode !== '--gpu') {
    delete first.lens;
    save();
  }
}
if (dispatch) {
  const { shots: report } = load('out/check-film-3840x2160.json');
  assert.equal(Object.values(report).flatMap((s) => s.moments).length, 10);
  assert.ok(report.Cascade.fallen >= 4);
  config.shots = [first];
  first.frames = 5;
  first.offset = 20;
  delete first.lens;
  save();
}
if (duel) {
  config.shots = [first];
  assert.equal(load('out/check-film-1920x1080.json').shots.Parry.wristGapMm, 116);
  first.offset = 57;
  first.lens = { ...first.lens, samples: 2 };
  first.frames = 4;
  save();
}
if (alpine) {
  first.daylight.probes = false;
  first.offset = 84;
  delete first.lens;
  save();
}
const flags = mode === '--gpu' ? width : [...width, '--software'];
if (!process.env.CI || existsSync('/usr/bin/google-chrome')) console.log('Using installed browser');
else run('node_modules/playwright-core/cli.js', 'install', 'chromium');
run('studio.mjs', 'boards', ...flags);
const folder = 'out/boards-film-320x180';
if (portrait || performer) {
  assert.ok(existsSync(join(cwd, folder, first.id + '-study.jpg')));
  delete first.study;
  first.frames = 5;
  first.offset = 26;
} else if (dispatch) {
  first.offset = 23;
} else {
  for (const shot of shots) shot.frames = 4;
  delete config.captions;
  config.audio = config.audio.slice(0, 1);
}
save();
run('studio.mjs', 'boards', ...flags);
assert.ok(!readdirSync(join(cwd, folder)).some((f) => /study|zones|-f\d+\.png/.test(f)));
run('studio.mjs', 'render', ...flags);
const mp4 = 'out/film-320x180.mp4';
if (duel || portrait) {
  const tags = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format_tags=comment', '-of', 'json', mp4],
    { cwd, encoding: 'utf8' },
  );
  assert.match(tags, /Digital Reality Lab/);
  if (duel) assert.match(tags, /mocap.cs.cmu.edu/);
}
run('review.mjs', mp4, ...width);
const report = load(
  'out/' + readdirSync(join(cwd, 'out')).find((x) => x.startsWith('review-')) + '/audit.json',
);
assert.deepEqual(report.failures, []);
assert.equal(report.decoded, portrait || performer || dispatch ? 5 : alpine || duel ? 4 : 12);
assert.equal(report.sha256, load('out/film-320x180.quality.json').sha256);
if (mode !== '--gpu') {
  assert.equal(report.rendering.gpu.vendor, 'software');
  assert.equal(report.rendering.encoder, 'libx264');
}
if (mode === '--gpu' && load('out/gpu.json').webgl.vendor === 'nvidia')
  assert.equal(report.rendering.gpu.vendor, 'nvidia');
assert.ok(readdirSync(join(cwd, 'out/history')).length === 1);
console.log('Studio smoke passed', variant);
