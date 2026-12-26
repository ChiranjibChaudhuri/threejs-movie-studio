// Map timed mouth cues to a rig. Each vector is [jawOpen, round, spread, lipBite, tongueUp].
// Override the map for a particular character's shapes or a different alignment vocabulary.
const shapes = {
  X: [0, 0, 0, 0, 0],
  A: [0, 0, 0, 0, 0],
  B: [0.12, 0, 0.35, 0, 0],
  C: [0.48, 0, 0.58, 0, 0],
  D: [0.94, 0, 0.12, 0, 0],
  E: [0.55, 0.67, 0, 0, 0],
  F: [0.21, 0.97, 0, 0, 0],
  G: [0.07, 0, 0.06, 0.95, 0],
  H: [0.42, 0, 0.22, 0, 0.9],
};

// Compile once, then sample in seconds relative to the actual start of the dry recording.
export function visemes(cues, map = shapes, fade = 0.045) {
  const rest = map.X;
  if (!Array.isArray(rest) || !(fade > 0)) throw Error('Supply a rest pose X and positive fade');
  const spans = [];
  let last = 0;
  for (const { start, end, value } of cues) {
    const v = map[value];
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < last ||
      end <= start ||
      !Array.isArray(v) ||
      v.length !== rest.length ||
      !v.every(Number.isFinite)
    ) {
      throw Error('Invalid mouth cue at ' + start + ' for ' + value);
    }
    if (start > last) spans.push({ start: last, end: start, v: rest });
    spans.push({ start, end, v });
    last = end;
  }
  return (seconds) => {
    if (seconds < 0 || seconds >= last) return rest.slice();
    let lo = 0,
      hi = spans.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (spans[mid].end <= seconds) lo = mid + 1;
      else hi = mid;
    }
    const { start, end, v } = spans[lo];
    const next = spans[lo + 1]?.v ?? rest;
    const x = Math.max(0, 1 - (end - seconds) / Math.min(fade, (end - start) * 0.45));
    const blend = x * x * (3 - 2 * x);
    return v.map((a, i) => a + (next[i] - a) * blend);
  };
}
