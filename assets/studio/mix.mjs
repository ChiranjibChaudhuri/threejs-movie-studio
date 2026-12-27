export function mix({ tracks, start, end, fps, seconds, cache, action, tag, ff }) {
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
