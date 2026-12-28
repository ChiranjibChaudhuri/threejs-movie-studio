// Inspect the actual encoded cut. This script gathers evidence. It cannot approve the picture.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { timeline, subtitles } from './src/timeline.js';
const { positionals, values: opt } = parseArgs({
  allowPositionals: true,
  options: {
    film: { type: 'string', default: 'film.json' },
    out: { type: 'string' },
    shot: { type: 'string' },
    width: { type: 'string' },
    notes: { type: 'string' },
    srt: { type: 'string' },
    compare: { type: 'string' },
  },
});
function requireOK(ok, msg) {
  if (!ok) throw Error(msg);
}
requireOK(
  positionals.length === 1,
  'node review.mjs <movie.mp4> [--film film.json] [--width 960] [--shot ID] [--notes cues.json] [--out folder] [--srt film.srt] [--compare baseline.mp4]',
);
const file = path.resolve(positionals[0]);
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const film = read(opt.film),
  { fps } = film,
  plan = timeline(film);
const cuts = plan.cuts.filter((c) => !opt.shot || c.shot.id === opt.shot);
requireOK(cuts.length, 'Unknown shot');
const first = cuts[0].start,
  last = cuts.at(-1).end,
  total = last - first;
const notes = opt.notes ? read(opt.notes) : {};
const events = notes.events ?? [];
requireOK(
  Array.isArray(events) &&
    events.every(
      (e) =>
        Number.isSafeInteger(e.frame) &&
        e.frame >= first &&
        e.frame < last &&
        typeof e.title === 'string' &&
        e.title.trim(),
    ),
  'Give each event a title and a zero-based film frame inside this export',
);
const width = Number(opt.width ?? film.width),
  height = 2 * Math.round((width * film.height) / film.width / 2);
requireOK(Number.isSafeInteger(width) && width >= 2 && width % 2 === 0, 'Give the expected even width');
const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', file]));
const v = probe.streams.find((s) => s.codec_type === 'video'),
  a = probe.streams.find((s) => s.codec_type === 'audio');
requireOK(v, 'Missing video stream');
const failures = [],
  flags = [];
function check(ok, msg) {
  if (!ok) failures.push(msg);
}
const [num, den] = v.avg_frame_rate.split('/').map(Number);
check(Math.abs(num / den - fps) < 0.0001, 'Unexpected average frame rate');
check(v.width === width && v.height === height, 'Output size differs from the requested size');
check(!v.nb_frames || Number(v.nb_frames) === total, 'Container frame count mismatch');
check(Math.abs(Number(v.duration) - total / fps) <= 0.5 / fps, 'Video duration mismatch');
const expectedAudio = plan.tracks.some((c) => c.end > first && c.start < last);
check(Boolean(a) === expectedAudio, 'Soundtrack presence differs from the edit plan');
const expectedSrt = subtitles(plan.subs, fps, first, last);
const meta = path.parse(file);
const srt = opt.srt ?? path.join(meta.dir, meta.name + '.srt');
const cleanSrt = (s) =>
  s
    .replace(/^\uFEFF/, '')
    .replaceAll('\r\n', '\n')
    .trim();
if (expectedSrt || opt.srt || fs.existsSync(srt)) {
  check(fs.existsSync(srt), 'Missing planned subtitle sidecar');
  if (fs.existsSync(srt))
    check(
      cleanSrt(fs.readFileSync(srt, 'utf8')) === cleanSrt(expectedSrt),
      'Subtitle sidecar differs from the planned text or timing',
    );
}
if (a) {
  check(
    Math.abs(Number(a.duration) - total / fps) <= Math.max(0.04, 1 / fps),
    'Audio duration mismatch',
  );
  check(
    Math.abs(Number(a.start_time) - Number(v.start_time)) <= 1 / fps,
    'Stream start offset exceeds one frame',
  );
}
const hash = createHash('sha256');
for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
const sha = hash.digest('hex');
let rendering;
const sidecar = path.join(meta.dir, meta.name + '.quality.json');
if (fs.existsSync(sidecar)) {
  const quality = read(sidecar);
  if (quality.sha256 === sha) {
    rendering = { gpu: quality.gpu, encoder: quality.encoder, thermal: quality.thermal };
    events.push(...(quality.events ?? []).filter((e) => e.frame >= first && e.frame < last));
  } else console.warn('Skipped quality notes from a different movie.');
}
const out = path.resolve(opt.out ?? path.join('out', 'review-' + sha.slice(0, 10)));
fs.mkdirSync(out, { recursive: true });
const identity = path.join(out, 'source.sha256');
if (fs.existsSync(identity))
  requireOK(
    fs.readFileSync(identity, 'utf8') === sha,
    'Review folder belongs to another export. Choose a new --out.',
  );
else requireOK(!fs.readdirSync(out).length, 'Choose a new review folder');
fs.writeFileSync(identity, sha);
console.log('Scanning ' + total + ' frames of ' + path.basename(file));
const small = 96 * 54;
const cutsAt = new Set(cuts.map((c) => c.start - first));
const raw = spawn(
  'ffmpeg',
  [
    '-v',
    'error',
    '-nostdin',
    '-xerror',
    '-i',
    file,
    '-map',
    '0:v:0',
    '-vf',
    'scale=96:54:flags=area,format=gray',
    '-fps_mode',
    'passthrough',
    '-f',
    'rawvideo',
    'pipe:1',
  ],
  { stdio: ['ignore', 'pipe', 'inherit'] },
);
const finished = new Promise((resolve, reject) => {
  raw.once('error', reject);
  raw.once('close', resolve);
});
let count = 0,
  tail = Buffer.alloc(0),
  prev,
  prev2,
  lastDiff = 0,
  black = null,
  hold = null;
function flag(frame, reason, end = frame) {
  const limit = (i) => Math.min(Math.max(i, 0), total - 1);
  flags.push({ frame: limit(frame), reason, end: limit(end) });
}
function flushBlack(i) {
  if (black !== null && i - black >= 2) flag(black, 'Near black', i - 1);
  black = null;
}
function flushHold(i) {
  if (hold !== null && i - hold >= Math.ceil(0.4 * fps)) flag(hold, 'Near still', i - 1);
  hold = null;
}
for await (const chunk of raw.stdout) {
  const data = Buffer.concat([tail, chunk]);
  let offset = 0;
  for (; offset + small <= data.length; offset += small) {
    const now = data.subarray(offset, offset + small);
    let bright = 0,
      d = 0,
      across = 0;
    for (let i = 0; i < small; i++) {
      if (now[i] > 22) bright++;
      if (prev) d += Math.abs(now[i] - prev[i]);
      if (prev2) across += Math.abs(now[i] - prev2[i]);
    }
    d /= small;
    across /= small;
    if (bright / small < 0.025) black ??= count;
    else flushBlack(count);
    if (d < 0.22 && count && !cutsAt.has(count)) hold ??= count - 1;
    else flushHold(count);
    if (!cutsAt.has(count)) {
      if (d > 33) flag(count, 'Abrupt picture change inside a shot');
      if (
        prev2 &&
        !cutsAt.has(count - 1) &&
        Math.min(d, lastDiff) > 7 &&
        across < 0.31 * Math.min(d, lastDiff)
      )
        flag(count - 1, 'Possible one-frame pop');
    }
    prev2 = prev;
    prev = now;
    lastDiff = d;
    count++;
  }
  tail = data.subarray(offset);
}
requireOK((await finished) === 0 && tail.length === 0, 'Failed video decode');
flushBlack(count);
flushHold(count);
check(count === total, 'Decoded ' + count + ' frames, expected ' + total);
const sound = {};
if (a) {
  const run = spawnSync(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'info',
      '-nostats',
      '-xerror',
      '-i',
      file,
      '-map',
      '0:a:0',
      '-af',
      'silencedetect=n=-58dB:d=0.6,ebur128=peak=true:framelog=verbose',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
  if (run.status !== 0) throw run.error ?? Error(run.stderr);
  const log = run.stderr;
  sound.lufs = log.match(/I:\s+([-\d.inf]+) LUFS/i)?.[1];
  sound.truePeak = log.match(/Peak:\s+([-\d.inf]+) dBFS/i)?.[1];
  if (Number(sound.truePeak) >= -1)
    flags.push({
      frame: 0,
      end: total - 1,
      reason: 'Mix peak at or above −1 dBTP. Check headroom throughout',
    });
  let start = 0;
  for (const line of log.split('\n')) {
    const silence = line.match(/silence_(start|end):\s*([\d.]+)/);
    if (!silence) continue;
    if (silence[1] === 'start') start = Math.floor(Number(silence[2]) * fps);
    else flag(start, 'Quiet interval', Math.ceil(Number(silence[2]) * fps) - 1);
  }
}
const pts = execFileSync(
  'ffprobe',
  ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', file],
  { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
)
  .trim()
  .split(/\r?\n/)
  .map(Number)
  .sort((x, y) => x - y);
const irregular = pts.findIndex(
  (t, i) => !Number.isFinite(t) || Math.abs((t - pts[0]) * fps - i) > 0.04,
);
check(irregular === -1, 'Uneven presentation timing near local frame ' + irregular);
const wanted = new Set();
function choose(nums) {
  const ok = [...new Set(nums)].filter((i) => i >= 0 && i < Math.min(total, count));
  for (const n of ok) wanted.add(n);
  return ok;
}
const proofs = cuts.map(({ shot, start, end }) => ({
  id: shot.id,
  beat: shot.beat,
  frames: choose([0, 0.25, 0.5, 0.75, 1].map((x) => start - first + Math.round(x * (end - start - 1)))),
}));
const joins = cuts.slice(1).map(({ shot, start }, i) => ({
  id: cuts[i].shot.id + ' → ' + shot.id,
  frames: choose([-2, -1, 0, 1].map((j) => start - first + j)),
}));
function around(n) {
  return choose([-2, -1, 0, 1, 2].map((j) => n + j));
}
const evidence = events.map((e) => ({ ...e, frames: around(e.frame - first) }));
const cues = [
  ...plan.subs.map((c) => ({ ...c, label: 'Caption · ' + c.text })),
  ...plan.tracks.map((c) => ({ ...c, label: c.file })),
]
  .filter((c) => c.start < last && c.end > first)
  .map((c) => ({
    label: c.label,
    frames: choose([c.start - 1, c.start, c.end - 1, c.end].map((n) => n - first)),
  }));
for (const f of flags.slice(0, 60)) f.frames = choose([f.frame - 1, f.frame, f.frame + 1, f.end]);
const wantedFrames = [...wanted].sort((x, y) => x - y);
let comparison = null;
if (opt.compare) {
  const baseline = path.resolve(opt.compare);
  requireOK(fs.existsSync(baseline), 'Baseline file not found: ' + baseline);
  const ssimLog = path.join(out, 'ssim.log');
  const psnrLog = path.join(out, 'psnr.log');
  const cmpRun = spawnSync(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-i',
      file,
      '-i',
      baseline,
      '-filter_complex',
      `[0:v]split=2[a1][a2];[1:v]split=2[b1][b2];[a1][b1]ssim=stats_file=${path.basename(ssimLog)}[s];[a2][b2]psnr=stats_file=${path.basename(psnrLog)}[p]`,
      '-map',
      '[s]',
      '-map',
      '[p]',
      '-f',
      'null',
      '-',
    ],
    { cwd: out, encoding: 'utf8' },
  );
  if (cmpRun.status === 0 && fs.existsSync(ssimLog)) {
    const ssimRows = fs
      .readFileSync(ssimLog, 'utf8')
      .trim()
      .split(/\r?\n/)
      .map((line) => {
        const n = Number(line.match(/n:(\d+)/)?.[1]);
        const val = Number(line.match(/All:([\d.]+)/)?.[1]);
        return { frame: n - 1, ssim: val };
      })
      .filter((r) => Number.isFinite(r.frame) && Number.isFinite(r.ssim));
    const psnrVals = fs.existsSync(psnrLog)
      ? fs
          .readFileSync(psnrLog, 'utf8')
          .trim()
          .split(/\r?\n/)
          .map((line) => Number(line.match(/psnr_avg:([\d.inf]+)/)?.[1]))
          .filter(Number.isFinite)
      : [];
    const meanSsim = ssimRows.length
      ? +(ssimRows.reduce((a, b) => a + b.ssim, 0) / ssimRows.length).toFixed(5)
      : null;
    const minSsim = ssimRows.length ? Math.min(...ssimRows.map((r) => r.ssim)) : null;
    const meanPsnr = psnrVals.length
      ? +(psnrVals.reduce((a, b) => a + b, 0) / psnrVals.length).toFixed(2)
      : null;
    const worstFrames = [...ssimRows]
      .sort((a, b) => a.ssim - b.ssim)
      .slice(0, 6)
      .filter((r) => r.ssim < 0.9999);
    const diffImages = [];
    for (const w of worstFrames) {
      const img = 'diff-' + String(w.frame).padStart(6, '0') + '.jpg';
      const dr = spawnSync(
        'ffmpeg',
        [
          '-nostdin',
          '-v',
          'error',
          '-y',
          '-i',
          file,
          '-i',
          baseline,
          '-filter_complex',
          `[0:v]select=eq(n\\,${w.frame}),setpts=PTS-STARTPTS[a];[1:v]select=eq(n\\,${w.frame}),setpts=PTS-STARTPTS[b];[a][b]blend=all_mode=difference,eq=contrast=4:brightness=0.1`,
          '-frames:v',
          '1',
          img,
        ],
        { cwd: out, stdio: 'pipe' },
      );
      if (dr.status === 0) diffImages.push({ ...w, image: img });
    }
    comparison = { baseline: path.basename(baseline), meanSsim, minSsim, meanPsnr, worstFrames: diffImages };
  }
}
const data = {
  rendering,
  sha256: sha,
  source: path.basename(file),
  first,
  expectedFrames: total,
  decoded: count,
  fps,
  width: v.width,
  height: v.height,
  sound,
  failures,
  flags,
  proofs,
  joins,
  evidence,
  cues,
  comparison,
  summary: notes.summary,
  frames: wantedFrames,
};
fs.writeFileSync(path.join(out, 'audit.json'), JSON.stringify(data, null, 2));
requireOK(wantedFrames.length, 'No frames to extract');
// Balance the expression so long selections do not overflow the filter parser.
function select(nums) {
  if (nums.length === 1) return 'eq(n,' + nums[0] + ')';
  const split = nums.length >> 1;
  return '(' + select(nums.slice(0, split)) + '+' + select(nums.slice(split)) + ')';
}
fs.writeFileSync(path.join(out, 'select.txt'), "select='" + select(wantedFrames) + "'");
const stills = spawnSync(
  'ffmpeg',
  [
    '-nostdin',
    '-v',
    'error',
    '-y',
    '-xerror',
    '-i',
    file,
    '-map',
    '0:v:0',
    '-filter_script:v',
    'select.txt',
    '-fps_mode',
    'passthrough',
    '-q:v',
    '2',
    '-start_number',
    '0',
    'image-%06d.jpg',
  ],
  { cwd: out, stdio: 'inherit' },
);
if (stills.status !== 0) throw stills.error ?? Error('Could not extract review frames');
const pictures = new Map(
  wantedFrames.map((n, i) => [n, 'image-' + String(i).padStart(6, '0') + '.jpg']),
);
for (const name of pictures.values())
  requireOK(fs.statSync(path.join(out, name)).size, 'Missing review image ' + name);
console.log(
  'Decoded ' + count + ' frames, ' + flags.length + ' leads, ' + pictures.size + ' full-size stills',
);
const esc = (value = '') =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const rel = path.relative(out, file);
const src = path.isAbsolute(rel)
  ? pathToFileURL(file).href
  : rel.split(path.sep).map(encodeURIComponent).join('/');
function tc(n) {
  const sec = Math.floor(n / fps);
  return [Math.floor(sec / 60), sec % 60, n % fps].map((x) => String(x).padStart(2, '0')).join(':');
}
function seek(n, title = tc(n)) {
  return `<button data-frame="${n}" type="button">${esc(title)} ↗</button>`;
}
function photo(n) {
  if (!pictures.has(n)) return '<span>Unavailable</span>';
  return `<figure><a href="${pictures.get(n)}" target="_blank" rel="noopener"><img loading="lazy" width="${v.width}" height="${v.height}" alt="Frame ${n + first}" src="${pictures.get(n)}"></a><figcaption>${seek(n)} <small>f${n + first}</small></figcaption></figure>`;
}
function strip(frames) {
  return `<div class="strip">${frames.map(photo).join('')}</div>`;
}
function sheet(items) {
  return items
    .map(
      (row) =>
        `<article><b>${esc(row.id ?? row.label)}</b> ${esc(row.beat)}${strip(row.frames)}</article>`,
    )
    .join('');
}
const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(film.title)} · Picture review</title>
<style>
*{box-sizing:border-box}body{font:16px/1.55 system-ui;background:#11191e;color:#e9edeb;margin:0 auto;padding:4vw;max-width:1480px}header,article,details{border-bottom:1px solid #394249;padding:22px 0}
label,b,a,button,summary{color:#ffcd84}label{font-size:12px;text-transform:uppercase;letter-spacing:.14em}
h1,h2{line-height:1.1;letter-spacing:-.035em;margin:.4em 0}h1{font-size:clamp(32px,5vw,64px)}h2{font-size:clamp(22px,2vw,34px)}
p{max-width:82ch;color:#c6d3d6}small,footer{color:#9aafb5;font-size:13px;overflow-wrap:anywhere}nav{display:flex;flex-wrap:wrap;gap:14px;align-items:center}
a{text-underline-offset:4px}summary{cursor:pointer;font-size:20px;font-weight:600}
button{background:#223138;border:0;border-radius:4px;padding:6px 9px;font:13px monospace;cursor:pointer}
button:hover{background:#34444f}figure{margin:0;min-width:0}figcaption{margin:6px 0}video,img{display:block;width:100%;height:auto;border-radius:5px}video{max-height:66vh;background:#080d10;margin:16px 0}article.focus{display:grid;grid-template-columns:1.1fr 1fr;gap:3vw;padding:32px 0;align-items:center}
.strip{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(175px,100%),1fr));gap:10px;margin-top:12px}
#player{scroll-margin:10px}.warn{color:#ff9b7e}footer{margin-top:28px}
@media(max-width:820px){article.focus{grid-template-columns:1fr}.strip{grid-template-columns:repeat(2,1fr)}}
</style>
<header><label>Picture review &nbsp; / &nbsp; ${cuts.length} shots &nbsp; / &nbsp; ${count} frames decoded</label>
<h1>${esc(film.title ?? path.basename(file))}</h1>
${rendering?.gpu ? '<p>' + esc(rendering.gpu.api) + ' · ' + esc(rendering.gpu.model) + ' · ' + esc(rendering.encoder) + '</p>' : ''}
${rendering?.thermal ? '<p>Peak GPU temperature ' + esc(rendering.thermal.peakCelsius) + ' °C · ' + esc(rendering.thermal.throttledSamples) + ' samples with thermal slowdown · ' + esc(rendering.thermal.pauseMs) + ' ms of render pauses</p>' : ''}
<nav>${evidence.length ? '<a href="#findings">Observations</a>' : ''}<a href="#shots">Shot coverage</a><a href="#joins">Cut pairs</a><a href="#cues">Sound &amp; captions</a><a href="#scan">Scan</a></nav>
<p>${esc(notes.summary)}</p>
${failures.map((f) => '<p class="warn">' + esc(f) + '</p>').join('')}
</header>
<section id="player"><video preload="metadata" src="${esc(src)}" controls></video>
<nav><button id="back">−1 frame</button><button id="next">+1 frame</button><output></output><a id="return" href="#findings">Return to notes</a></nav>
<p><small>Time is minutes, seconds and frames at ${fps} fps. Select a time to cue the movie or open a still for a full-size JPEG. Browser seeking is approximate. Frame numbers refer to the original edit.</small></p></section>
<section id="findings">${evidence
  .map((e) => {
    const n = e.frame - first;
    const id = cuts.find((c) => e.frame >= c.start && e.frame < c.end).shot.id;
    return `<article class="focus">${photo(n)}<div><label>${esc(id)} &nbsp; / &nbsp; ${esc(e.severity ?? 'Review')}</label><h2>${esc(e.title)}</h2><p>${esc(e.text)}</p>${e.fix ? '<p><b>Revision</b> &nbsp;' + esc(e.fix) + '</p>' : ''}<details><summary>Adjacent frames</summary>${strip(e.frames)}</details></div></article>`;
  })
  .join('')}</section>
<details id="shots"><summary>${proofs.length} shots · first to last frame</summary>${sheet(proofs)}</details>
<details id="joins"><summary>${joins.length} cuts · two frames either side</summary>${sheet(joins)}</details>
<details id="cues"><summary>${cues.length} planned audio and caption intervals</summary><p>Frames bracketing each cue in the edit plan. Check the actual sound and captions separately.</p>${sheet(cues)}</details>
<details id="scan" open><summary>Technical scan · ${failures.length} mismatches · ${flags.length} leads</summary>
<p>${v.width} × ${v.height} · ${fps} fps expected · ${count} of ${total} frames decoded · ${a ? esc(sound.lufs ?? 'unknown') + ' LUFS integrated · ' + esc(sound.truePeak ?? 'unknown') + ' dBTP' : 'no audio stream'}</p>
<p>A low-resolution brightness scan flags near-black frames, holds and abrupt changes. Fades, rests and quiet passages may be intentional. A clean scan cannot verify motion, details or sound by itself.</p>
${flags.map((f) => `<div>${seek(f.frame)} ${f.end === f.frame ? '' : ' to ' + tc(f.end)} · ${esc(f.reason)} ${f.frames?.length ? '<details><summary>Inspect frames</summary>' + strip(f.frames) + '</details>' : ''}</div>`).join('')}</details>
${
  comparison
    ? `<details id="compare" open><summary>Comparison vs ${esc(comparison.baseline)} · SSIM ${esc(comparison.meanSsim ?? 'n/a')} · PSNR ${esc(comparison.meanPsnr ?? 'n/a')} dB</summary>
<p>Minimum SSIM: ${esc(comparison.minSsim ?? 'n/a')}. Amplified (4×) difference maps for the most changed frames below.</p>
<div class="strip">${comparison.worstFrames.map((w) => `<figure><a href="${w.image}" target="_blank" rel="noopener"><img loading="lazy" alt="Diff frame ${w.frame}" src="${w.image}"></a><figcaption>${seek(w.frame)} <small>SSIM ${esc(w.ssim)}</small></figcaption></figure>`).join('')}</div></details>`
    : ''
}
<footer>${esc(path.basename(file))} · SHA-256 ${sha}</footer>
<script>
const v=document.querySelector('video'),fps=${fps},first=${first};
let origin=null;
function go(n){v.pause();v.currentTime=(Math.max(0,Math.min(${count - 1},n))+.25)/fps}
for(const b of document.querySelectorAll('button[data-frame]')) b.onclick=()=>{origin=b;go(Number(b.dataset.frame));document.querySelector('#player').scrollIntoView()};
document.querySelector('#return').onclick=e=>{if(origin){e.preventDefault();origin.focus();origin.scrollIntoView({block:'center'})}};
document.querySelector('#back').onclick=()=>go(Math.floor(v.currentTime*fps)-1);
document.querySelector('#next').onclick=()=>go(Math.floor(v.currentTime*fps)+1);
v.ontimeupdate=()=>document.querySelector('output').textContent='f'+(first+Math.min(${count - 1},Math.floor(v.currentTime*fps)));
for(const a of document.querySelectorAll('header a'))a.onclick=()=>{const d=document.querySelector(a.hash);if(d.tagName==='DETAILS')d.open=true};
</script></html>`;
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log(path.join(out, 'index.html'));
if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
}
