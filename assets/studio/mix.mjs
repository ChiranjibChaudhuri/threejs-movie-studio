// FFmpeg concat changes time bases. Restore integer frame ticks at every join.
export function transitionGraph(cuts, fps) {
  const clock = 'settb=1/' + fps + ',setpts=N';
  const chain = cuts.map((_, i) => '[' + i + ':v]' + clock + '[v' + i + ']');
  let prev = '[v0]';
  for (let i = 1; i < cuts.length; i++) {
    const tr = cuts[i].shot.transition;
    const label = i === cuts.length - 1 ? '[vout]' : '[vx' + i + ']';
    let join = 'concat=n=2:v=1:a=0';
    if (tr) {
      const offset = (cuts[i].start - cuts[0].start) / fps;
      const kind = tr.type === 'fadeblack' ? 'fadeblack' : 'fade';
      join = 'xfade=transition=' + kind + ':duration=' + (tr.frames / fps).toFixed(6) +
        ':offset=' + offset.toFixed(6);
    }
    chain.push(prev + '[v' + i + ']' + join + ',' + clock + label);
    prev = label;
  }
  return chain.join(';');
}

export function buildAudioGraph({ tracks, start, end, fps, seconds, master }) {
  const rows = tracks.filter((t) => t.end > start && t.start < end);
  if (!rows.length) return null;
  const args = [];
  const filters = [];
  const dialogueLabels = [];
  const bedRows = [];

  rows.forEach((c, i) => {
    args.push('-i', c.file);
    const skip = Math.max(0, start - c.start) / fps;
    const len = (Math.min(end, c.end) - Math.max(start, c.start)) / fps;
    const delay = Math.round((48000 * Math.max(0, c.start - start)) / fps);
    const chain = [
      'atrim=start=' + skip + ':duration=' + len,
      'asetpts=PTS-STARTPTS',
      'aresample=48000',
      'aformat=channel_layouts=stereo',
      'volume=' + (c.gainDb ?? 0) + 'dB',
    ];
    if (c.pan !== undefined && c.pan !== 0) {
      const left = Math.min(1, 1 - c.pan).toFixed(3);
      const right = Math.min(1, 1 + c.pan).toFixed(3);
      chain.push('pan=stereo|c0=' + left + '*c0|c1=' + right + '*c1');
    }
    if (c.fadeIn > 0) chain.push('afade=t=in:st=0:d=' + Math.min(len, c.fadeIn));
    if (c.fadeOut > 0)
      chain.push('afade=t=out:st=' + Math.max(0, len - c.fadeOut) + ':d=' + Math.min(len, c.fadeOut));
    chain.push('adelay=' + delay + 'S:all=1');

    const label = 'a' + i;
    filters.push('[' + i + ':a:0]' + chain.join(',') + '[' + label + ']');
    if (c.role === 'dialogue') dialogueLabels.push(label);
    if (c.bed && c.duckDb !== undefined && c.duckDb < 0) bedRows.push({ label, duckDb: c.duckDb });
  });

  const finalLabels = rows.map((_, i) => 'a' + i);
  if (bedRows.length && dialogueLabels.length) {
    // Combine dialogue cues into a single sidechain trigger bus.
    let scBus;
    if (dialogueLabels.length === 1) {
      const splitOut = bedRows.map((_, j) => '[sc' + j + ']');
      filters.push(
        '[' + dialogueLabels[0] + ']asplit=' + (splitOut.length + 1) + '[dlga]' + splitOut.join(''),
      );
      const idx = finalLabels.indexOf(dialogueLabels[0]);
      if (idx >= 0) finalLabels[idx] = 'dlga';
      scBus = bedRows.map((_, j) => 'sc' + j);
    } else {
      const splitOut = bedRows.map((_, j) => '[sc' + j + ']');
      const dupes = dialogueLabels.map((l, k) => {
        const main = 'dm' + k;
        const side = 'ds' + k;
        filters.push('[' + l + ']asplit=2[' + main + '][' + side + ']');
        const idx = finalLabels.indexOf(l);
        if (idx >= 0) finalLabels[idx] = main;
        return '[' + side + ']';
      });
      filters.push(
        dupes.join('') +
          'amix=inputs=' +
          dupes.length +
          ':normalize=0,asplit=' +
          splitOut.length +
          splitOut.join(''),
      );
      scBus = bedRows.map((_, j) => 'sc' + j);
    }
    bedRows.forEach(({ label, duckDb }, j) => {
      const ratio = Math.min(20, Math.max(1.5, Math.round(Math.pow(10, Math.abs(duckDb) / 14))));
      const out = 'dk' + j;
      filters.push(
        '[' +
          label +
          '][' +
          scBus[j] +
          ']sidechaincompress=threshold=0.02:ratio=' +
          ratio +
          ':attack=25:release=260[' +
          out +
          ']',
      );
      const idx = finalLabels.indexOf(label);
      if (idx >= 0) finalLabels[idx] = out;
    });
  }

  const tail = ['amix=inputs=' + finalLabels.length + ':normalize=0', 'apad', 'atrim=duration=' + seconds];
  if (master) {
    const lufs = master.lufs ?? -16;
    const tp = master.truePeak ?? -1.5;
    tail.push('loudnorm=I=' + lufs + ':TP=' + tp + ':LRA=11');
  }
  tail.push('alimiter=limit=0.94:latency=1');
  filters.push(finalLabels.map((l) => '[' + l + ']').join('') + tail.join(',') + '[mix]');
  return { args, filterComplex: filters.join(';') };
}

export function mix({ tracks, start, end, fps, seconds, cache, action, tag, master, ff }) {
  const graph = buildAudioGraph({ tracks, start, end, fps, seconds, master });
  if (!graph) return null;
  const file = cache + '/' + action + '-mix-' + tag + '.m4a';
  ff(
    ...graph.args,
    '-filter_complex',
    graph.filterComplex,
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
