const uint = (n) => Number.isSafeInteger(n) && n >= 0;
const name = (s) => typeof s === 'string' && /^[a-z0-9][a-z0-9_-]*$/i.test(s);
function need(ok, message) {
  if (!ok) throw Error(message);
}

export function timeline(film) {
  const { fps, width, height, seed, shots, audio = [], captions = [] } = film;
  need(
    uint(fps) && fps > 0 && fps <= 120 && uint(seed),
    'Use integer fps (1–120) and a nonnegative seed',
  );
  need(
    [width, height].every((v) => uint(v) && v >= 2 && !(v % 2)),
    'Dimensions must be positive even integers',
  );
  need(Array.isArray(shots) && shots.length, 'Provide at least one shot');
  const byId = new Map();
  let frames = 0;
  const cuts = shots.map((shot) => {
    need(
      name(shot.id) && name(shot.stage) && !byId.has(shot.id.toLowerCase()),
      'Invalid stage or duplicate/invalid ID: ' + shot.id,
    );
    need(
      uint(shot.frames) && shot.frames && uint(shot.offset ?? 0),
      'Invalid frame count or offset: ' + shot.id,
    );
    const cut = { shot, start: frames, end: frames + shot.frames };
    frames = cut.end;
    byId.set(shot.id.toLowerCase(), cut);
    return cut;
  });
  function cue(row) {
    const cut =
      row.shot === undefined ? { start: 0, end: frames } : cuts.find((c) => c.shot.id === row.shot);
    need(cut && uint(row.frame ?? 0), 'Invalid cue anchor ' + JSON.stringify(row));
    const start = cut.start + (row.frame ?? 0);
    const end = row.frames === undefined ? frames : start + row.frames;
    need(
      start < cut.end && uint(end) && end > start && end <= frames,
      'Cue outside timeline: ' + JSON.stringify(row),
    );
    return { ...row, start, end };
  }
  const tracks = audio.map((row) => {
    need(
      typeof row.file === 'string' &&
        /^audio\/[a-z0-9_ .-]+\.(wav|mp3|m4a|flac|ogg)$/i.test(row.file) &&
        Number.isFinite(row.gainDb ?? 0),
      'Invalid audio file or gain',
    );
    return cue(row);
  });
  const subs = captions
    .map((row) => {
      need(
        typeof row.text === 'string' && row.text.trim() && uint(row.frames),
        'Caption needs text and frames',
      );
      return cue(row);
    })
    .sort((a, b) => a.start - b.start);
  return { cuts, frames, tracks, subs };
}

export function timing(shot, frame, fps) {
  need(uint(frame) && frame < shot.frames, 'Frame outside shot');
  return {
    shot,
    frame,
    fps,
    t: frame / fps,
    time: ((shot.offset ?? 0) + frame) / fps,
    u: frame / Math.max(1, shot.frames - 1),
  };
}

export function subtitles(subs, fps, start, end) {
  function stamp(frame) {
    const ms = Math.round((1000 * (frame - start)) / fps);
    const pad = (v, n = 2) => String(Math.floor(v)).padStart(n, '0');
    return (
      [pad(ms / 3600000), pad((ms / 60000) % 60), pad((ms / 1000) % 60)].join(':') +
      ',' +
      pad(ms % 1000, 3)
    );
  }
  return subs
    .filter((c) => c.end > start && c.start < end)
    .map((c, i) =>
      [i + 1, stamp(Math.max(start, c.start)) + ' --> ' + stamp(Math.min(end, c.end)), c.text, ''].join(
        '\n',
      ),
    )
    .join('\n');
}
