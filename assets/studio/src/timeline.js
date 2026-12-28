const uint = (n) => Number.isSafeInteger(n) && n >= 0;
const name = (s) => typeof s === 'string' && /^[a-z0-9][a-z0-9_-]*$/i.test(s);
function need(ok, message) {
  if (!ok) throw Error(message);
}

function validateHuman(settings) {
  if (settings === undefined) return;
  need(
    settings &&
      typeof settings === 'object' &&
      !Array.isArray(settings) &&
      Object.keys(settings).every((k) =>
        ['detail', 'motion', 'capture', 'costume', 'faces', 'skin', 'pair', 'dynamics'].includes(k),
      ),
    'Expected human.detail, human.motion, human.capture, human.costume, human.skin, human.faces, human.pair or human.dynamics',
  );
  const { faces, skin, pair, dynamics } = settings;
  const bvh = (path) => typeof path === 'string' && /^media\/[a-z0-9_-]+\.bvh$/i.test(path);
  if (faces !== undefined && faces !== false)
    need(
      Array.isArray(faces) &&
        faces.length >= 1 &&
        faces.length <= 2 &&
        faces.every((p) => typeof p === 'string' && /^media\/[a-z0-9_-]+\.json$/i.test(p)),
      'Invalid human.faces',
    );
  if (skin !== undefined) need(typeof skin === 'boolean', 'Invalid human.skin');
  if (dynamics !== undefined)
    need([false, 'cloth', 'full'].includes(dynamics), 'Invalid human.dynamics');
  if (pair !== undefined && pair !== false)
    need(
      pair &&
        Object.keys(pair).every((k) =>
          ['takes', 'contact', 'frame', 'point', 'normal', 'spacing'].includes(k),
        ) &&
        (pair.frame === undefined || uint(pair.frame)) &&
        (pair.spacing === undefined ||
          (Number.isFinite(pair.spacing) && pair.spacing >= 0 && pair.spacing <= 1)) &&
        [pair.point, pair.normal].every(
          (v) =>
            v === undefined || (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)),
        ) &&
        (pair.normal === undefined || Math.hypot(...pair.normal) > 1e-6) &&
        Array.isArray(pair.takes) &&
        pair.takes.length === 2 &&
        pair.takes.every(bvh) &&
        Array.isArray(pair.contact) &&
        pair.contact.length === 2 &&
        pair.contact.every((t) => Number.isFinite(t) && t >= 0),
      'Invalid human.pair',
    );
  if (settings.costume !== undefined)
    need(['armor', 'martial'].includes(settings.costume), 'Invalid human.costume');
  if (settings.capture !== undefined)
    need(
      settings.capture === false ||
        (typeof settings.capture === 'string' &&
          /^media\/[a-z0-9_-]+\.bvh$/i.test(settings.capture)),
      'Invalid human.capture',
    );
  if (settings.detail !== undefined)
    need(['draft', 'standard', 'high'].includes(settings.detail), 'Invalid human.detail');
  if (settings.motion !== undefined)
    need(['authored', 'natural'].includes(settings.motion), 'Invalid human.motion');
}

export function timeline(film) {
  const {
    fps,
    width,
    height,
    seed,
    shots,
    audio = [],
    captions = [],
    graphics = [],
    audioMaster,
  } = film;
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
  validateHuman(film.human);
  const cuts = shots.map((source, idx) => {
    validateHuman(source.human);
    const shot = film.human ? { ...source, human: { ...film.human, ...source.human } } : source;
    need(
      name(shot.id) && name(shot.stage) && !byId.has(shot.id.toLowerCase()),
      'Invalid stage or duplicate/invalid ID: ' + shot.id,
    );
    need(
      uint(shot.frames) && shot.frames && uint(shot.offset ?? 0),
      'Invalid frame count or offset: ' + shot.id,
    );
    if (shot.transition !== undefined) {
      need(idx > 0, 'First shot cannot declare a cut transition: ' + shot.id);
      need(
        shot.transition &&
          ['dissolve', 'fadeblack'].includes(shot.transition.type) &&
          uint(shot.transition.frames) &&
          shot.transition.frames >= 1 &&
          shot.transition.frames < Math.min(shots[idx - 1].frames, shot.frames),
        'Invalid transition duration on shot: ' + shot.id,
      );
    }
    // Adjacent shots share the transition interval in the finished edit.
    const overlap = shot.transition?.frames ?? 0;
    if (overlap) {
      const previous = shots[idx - 1];
      need(
        (previous.transition?.frames ?? 0) + overlap <= previous.frames,
        'Overlapping transitions on shot: ' + previous.id,
      );
    }
    const start = frames - overlap;
    const cut = { shot, start, end: start + shot.frames };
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
    if (row.fadeIn !== undefined)
      need(Number.isFinite(row.fadeIn) && row.fadeIn >= 0, 'Invalid audio fadeIn');
    if (row.fadeOut !== undefined)
      need(Number.isFinite(row.fadeOut) && row.fadeOut >= 0, 'Invalid audio fadeOut');
    if (row.pan !== undefined)
      need(
        Number.isFinite(row.pan) && row.pan >= -1 && row.pan <= 1,
        'Audio pan must be in [-1, 1]',
      );
    if (row.duckDb !== undefined)
      need(
        Number.isFinite(row.duckDb) && row.duckDb >= -40 && row.duckDb <= 0,
        'Audio duckDb must be in [-40, 0]',
      );
    if (row.role !== undefined)
      need(['dialogue', 'sfx', 'music', 'ambience'].includes(row.role), 'Invalid audio role');
    return cue(row);
  });
  if (audioMaster !== undefined) {
    need(
      audioMaster &&
        typeof audioMaster === 'object' &&
        Number.isFinite(audioMaster.lufs ?? -16) &&
        Number.isFinite(audioMaster.truePeak ?? -1.5),
      'Invalid audioMaster settings',
    );
  }
  const subs = captions
    .map((row) => {
      need(
        typeof row.text === 'string' && row.text.trim() && uint(row.frames),
        'Caption needs text and frames',
      );
      if (row.speaker !== undefined)
        need(
          typeof row.speaker === 'string' && row.speaker.trim(),
          'Caption speaker must be a non-empty string',
        );
      return cue(row);
    })
    .sort((a, b) => a.start - b.start);
  const gfx = graphics
    .map((row) => {
      need(
        row &&
          ['title', 'lowerThird', 'card'].includes(row.type ?? 'title') &&
          typeof row.text === 'string' &&
          row.text.trim() &&
          uint(row.frames) &&
          row.frames > 0,
        'Graphic needs type, text and positive frames',
      );
      if (row.y !== undefined)
        need(
          Number.isFinite(row.y) && row.y >= 0.05 && row.y <= 0.95,
          'Graphic y must be a finite number in [0.05, 0.95]',
        );
      return {
        type: 'title',
        align: 'center',
        color: '#f6f1e4',
        margin: 0.08,
        ...cue(row),
      };
    })
    .sort((a, b) => a.start - b.start);
  return { cuts, frames, tracks, subs, graphics: gfx };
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
      [
        i + 1,
        stamp(Math.max(start, c.start)) + ' --> ' + stamp(Math.min(end, c.end)),
        c.text,
        '',
      ].join('\n'),
    )
    .join('\n');
}
