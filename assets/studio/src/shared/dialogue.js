// Dialogue timing, previs lip-sync, captioning and multi-character scene direction.
// All functions are pure and deterministic (safe in both Node and browser).
// NOTE: textToVisemes() is a grapheme heuristic intended for previs, blocking and
// silent review passes. For final spoken films, supply real phoneme alignments
// (for example from Rhubarb on the dry recorded WAV) via line.cues.

const DELIVERY_RATES = {
  whisper: 0.85,
  measured: 0.82,
  slow: 0.78,
  normal: 1.0,
  urgent: 1.22,
  rushed: 1.32,
};

const clamp01 = (x) => Math.max(0, Math.min(1, x));

function positiveFinite(value, label) {
  if (!Number.isFinite(value) || value <= 0)
    throw Error(label + ' must be a positive finite number');
  return value;
}

export function estimateSpeechDuration(text, { wpm = 148, delivery = 'normal', fps = 24 } = {}) {
  if (typeof text !== 'string') throw Error('estimateSpeechDuration expects text string');
  positiveFinite(wpm, 'wpm');
  positiveFinite(fps, 'fps');
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const mult = DELIVERY_RATES[delivery] ?? 1.0;

  let pauseSec = 0;
  let rest = trimmed;
  const ellipses = rest.match(/\.{3}|—|--/g);
  if (ellipses) {
    pauseSec += ellipses.length * 0.28;
    rest = rest.replace(/\.{3}|—|--/g, ' ');
  }
  const commas = rest.match(/,/g);
  if (commas) pauseSec += commas.length * 0.18;
  const semis = rest.match(/[;:]/g);
  if (semis) pauseSec += semis.length * 0.24;
  const stops = rest.match(/[.!?]/g);
  if (stops) pauseSec += stops.length * 0.34;

  const seconds = words ? Math.max(0.35, (words / (wpm * mult)) * 60 + pauseSec) : 0;
  return { words, seconds, frames: Math.ceil(seconds * fps) };
}

const VISEME_WEIGHTS = {
  A: 0.9,
  B: 0.75,
  C: 1.45,
  D: 1.5,
  E: 1.45,
  F: 1.35,
  G: 0.75,
  H: 0.72,
  X: 0.5,
};

function tokenizeVisemes(text) {
  const s = text.toLowerCase();
  const raw = [];
  for (let i = 0; i < s.length; ) {
    const tri = s.slice(i, i + 3);
    const bi = s.slice(i, i + 2);
    const ch = s[i];
    if (tri === '...') {
      raw.push({ value: 'X', w: 2.1 });
      i += 3;
    } else if (bi === '--') {
      raw.push({ value: 'X', w: 1.8 });
      i += 2;
    } else if (bi === 'oo' || bi === 'ou' || bi === 'qu') {
      raw.push({ value: 'F', w: VISEME_WEIGHTS.F });
      i += 2;
    } else if (bi === 'aw' || bi === 'au' || bi === 'oh') {
      raw.push({ value: 'E', w: VISEME_WEIGHTS.E });
      i += 2;
    } else if (bi === 'ah' || bi === 'ai') {
      raw.push({ value: 'D', w: VISEME_WEIGHTS.D });
      i += 2;
    } else if (bi === 'ee' || bi === 'ea' || bi === 'ey') {
      raw.push({ value: 'C', w: VISEME_WEIGHTS.C });
      i += 2;
    } else if (bi === 'th') {
      raw.push({ value: 'H', w: VISEME_WEIGHTS.H });
      i += 2;
    } else if (bi === 'sh' || bi === 'ch') {
      raw.push({ value: 'B', w: VISEME_WEIGHTS.B });
      i += 2;
    } else if ('mbp'.includes(ch)) {
      raw.push({ value: 'A', w: VISEME_WEIGHTS.A });
      i += 1;
    } else if ('fv'.includes(ch)) {
      raw.push({ value: 'G', w: VISEME_WEIGHTS.G });
      i += 1;
    } else if ('uw'.includes(ch)) {
      raw.push({ value: 'F', w: VISEME_WEIGHTS.F });
      i += 1;
    } else if (ch === 'o') {
      raw.push({ value: 'E', w: VISEME_WEIGHTS.E });
      i += 1;
    } else if (ch === 'a') {
      raw.push({ value: 'D', w: VISEME_WEIGHTS.D });
      i += 1;
    } else if ('ei'.includes(ch)) {
      raw.push({ value: 'C', w: VISEME_WEIGHTS.C });
      i += 1;
    } else if ('lntdr'.includes(ch)) {
      raw.push({ value: 'H', w: VISEME_WEIGHTS.H });
      i += 1;
    } else if ('szcjkgqhyx'.includes(ch)) {
      raw.push({ value: 'B', w: VISEME_WEIGHTS.B });
      i += 1;
    } else if (ch === '—' || '.!?'.includes(ch)) {
      raw.push({ value: 'X', w: 2.1 });
      i += 1;
    } else if (',;:'.includes(ch)) {
      raw.push({ value: 'X', w: 1.3 });
      i += 1;
    } else if (/\s/.test(ch)) {
      raw.push({ value: 'X', w: 0.45 });
      i += 1;
    } else {
      i += 1;
    }
  }
  const collapsed = [];
  for (const tok of raw) {
    const prev = collapsed.at(-1);
    if (prev && prev.value === tok.value && tok.value !== 'A') {
      prev.w = Math.max(prev.w, tok.w) + (tok.value === 'X' ? 0.15 : 0.12);
    } else {
      collapsed.push({ ...tok });
    }
  }
  while (collapsed.length && collapsed[0].value === 'X') collapsed.shift();
  while (collapsed.length && collapsed.at(-1).value === 'X') collapsed.pop();
  return collapsed;
}

// Heuristic grapheme-to-Preston-Blair (A–H, X) viseme cues for previs & blocking.
// Prefer real forced alignment (e.g. Rhubarb on dry WAV) for final spoken films.
export function textToVisemes(
  text,
  { start = 0, duration, wpm = 148, delivery = 'normal' } = {},
) {
  if (typeof text !== 'string') throw Error('textToVisemes expects text string');
  if (!Number.isFinite(start) || start < 0)
    throw Error('textToVisemes start must be a non-negative finite number');
  const total =
    duration !== undefined
      ? positiveFinite(duration, 'duration')
      : estimateSpeechDuration(text, { wpm, delivery }).seconds;
  if (total <= 0) return [];
  const tokens = tokenizeVisemes(text);
  if (!tokens.length) return [];

  const minBilabial = 0.045;
  const sumW = tokens.reduce((acc, t) => acc + t.w, 0);
  let spans = tokens.map((t) => ({ value: t.value, dur: (t.w / sumW) * total }));

  // Protect bilabial closures (M/B/P) when total duration has enough room.
  const aIndices = spans.flatMap((s, i) => (s.value === 'A' ? [i] : []));
  if (aIndices.length && total > aIndices.length * minBilabial * 1.4) {
    let deficit = 0;
    let flexibleSum = 0;
    for (const s of spans) {
      if (s.value === 'A' && s.dur < minBilabial) {
        deficit += minBilabial - s.dur;
        s.dur = minBilabial;
      } else if (s.value !== 'A') {
        flexibleSum += s.dur;
      }
    }
    if (deficit > 0 && flexibleSum > deficit) {
      const shrink = (flexibleSum - deficit) / flexibleSum;
      for (const s of spans) if (s.value !== 'A') s.dur *= shrink;
    }
  }

  // Ensure strictly positive duration for every cue and exact fit to [start, start + total].
  const scale = total / spans.reduce((acc, s) => acc + s.dur, 0);
  const cues = [];
  let cursor = start;
  for (let i = 0; i < spans.length; i++) {
    const dur = Math.max(1e-4, spans[i].dur * scale);
    const end = i === spans.length - 1 ? start + total : Math.min(start + total, cursor + dur);
    if (end > cursor) {
      cues.push({ start: cursor, end, value: spans[i].value });
      cursor = end;
    }
  }
  return cues;
}

function wrapTwoLines(text, maxChars) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  const joined = words.join(' ');
  if (joined.length <= maxChars) return joined;

  // Pick a balanced word split that keeps both lines <= maxChars when possible.
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const fits = a.length <= maxChars && b.length <= maxChars;
    const score = (fits ? 0 : 1000) + Math.max(a.length, b.length) + Math.abs(a.length - b.length) * 0.25;
    if (!best || score < best.score) best = { text: a + '\n' + b, score };
  }
  return best ? best.text : joined;
}

export function dialogueToCaptions(
  lines,
  fps,
  { maxChars = 42, minFrames = 18, speakerPrefix = false } = {},
) {
  if (!Array.isArray(lines)) throw Error('dialogueToCaptions expects lines array');
  positiveFinite(fps, 'fps');
  if (!Number.isInteger(maxChars) || maxChars < 8)
    throw Error('maxChars must be an integer >= 8');
  if (!Number.isInteger(minFrames) || minFrames < 1)
    throw Error('minFrames must be a positive integer');

  return lines.map((line, i) => {
    if (!line || typeof line.text !== 'string' || !line.text.trim())
      throw Error('Caption line ' + i + ' requires non-empty text');
    const frame =
      line.frame !== undefined
        ? line.frame
        : Math.max(0, Math.round(positiveFiniteOrZero(line.start, 'line.start') * fps));
    let frames;
    if (line.durationFrames !== undefined) {
      frames = line.durationFrames;
    } else if (line.end !== undefined) {
      const startSec = line.start ?? frame / fps;
      frames = Math.round((line.end - startSec) * fps);
    } else if (line.duration !== undefined) {
      frames = Math.round(line.duration * fps);
    } else {
      frames = estimateSpeechDuration(line.text, { delivery: line.delivery, fps }).frames;
    }
    const label = line.speakerName ?? line.name ?? line.actor;
    const rawText =
      (speakerPrefix || line.offscreen) && label ? `${label}: ${line.text.trim()}` : line.text.trim();
    const out = {
      frame,
      frames: Math.max(minFrames, frames),
      text: wrapTwoLines(rawText, maxChars),
    };
    if (line.shot !== undefined) out.shot = line.shot;
    if (line.actor !== undefined) out.speaker = line.actor;
    return out;
  });
}

function positiveFiniteOrZero(value, label) {
  if (!Number.isFinite(value) || value < 0)
    throw Error(label + ' must be a non-negative finite number');
  return value;
}

function mergeNonOverlappingCues(cueLists) {
  const flat = cueLists
    .flat()
    .filter((c) => c && Number.isFinite(c.start) && Number.isFinite(c.end) && c.end > c.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const out = [];
  let cursor = 0;
  for (const c of flat) {
    const start = Math.max(cursor, c.start);
    if (c.end > start + 1e-4) {
      out.push({ start, end: c.end, value: c.value });
      cursor = c.end;
    }
  }
  return out;
}

function strictlyIncreasing(rows, minStep = 1e-4) {
  const sorted = [...rows].sort((a, b) => a.at - b.at);
  const out = [];
  for (const row of sorted) {
    const prev = out.at(-1);
    if (prev && Math.abs(row.at - prev.at) < minStep) {
      out[out.length - 1] = { ...row, at: prev.at };
    } else if (prev && row.at < prev.at) {
      out.push({ ...row, at: prev.at + minStep });
    } else {
      out.push({ ...row });
    }
  }
  return out;
}

function strictlyIncreasingGaze(rows, minStep = 1e-4) {
  const sorted = [...rows].sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const row of sorted) {
    const prev = out.at(-1);
    if (prev && Math.abs(row[0] - prev[0]) < minStep) {
      out[out.length - 1] = [prev[0], row[1], row[2]];
    } else {
      out.push([row[0], row[1], row[2]]);
    }
  }
  return out;
}

export function dialogueScene({
  cast,
  lines,
  fps = 24,
  reactionDelay = 0.28,
  breathLead = 0.22,
  blinkInterval = 3.6,
} = {}) {
  if (!Array.isArray(cast) || !cast.length) throw Error('dialogueScene requires non-empty cast');
  if (!Array.isArray(lines)) throw Error('dialogueScene requires lines array');
  positiveFinite(fps, 'fps');
  if (!Number.isFinite(reactionDelay) || reactionDelay < 0)
    throw Error('reactionDelay must be non-negative');
  if (!Number.isFinite(breathLead) || breathLead < 0)
    throw Error('breathLead must be non-negative');
  positiveFinite(blinkInterval, 'blinkInterval');

  const castMap = new Map();
  for (const entry of cast) {
    if (typeof entry === 'string') castMap.set(entry, { id: entry, name: entry, baseMood: 'neutral' });
    else if (entry && typeof entry.id === 'string' && entry.id.trim())
      castMap.set(entry.id, {
        id: entry.id,
        name: entry.name ?? entry.id,
        baseMood: entry.baseMood ?? 'neutral',
      });
    else throw Error('Invalid cast entry in dialogueScene');
  }

  const normalized = lines
    .map((line, i) => {
      if (!line || !castMap.has(line.actor))
        throw Error('dialogueScene line ' + i + ' references unknown actor');
      if (line.to !== undefined && !castMap.has(line.to))
        throw Error('dialogueScene line ' + i + ' references unknown listener');
      if (typeof line.text !== 'string' || !line.text.trim())
        throw Error('dialogueScene line ' + i + ' requires text');
      const start = positiveFiniteOrZero(line.start ?? (line.frame ?? 0) / fps, 'line.start');
      const est = estimateSpeechDuration(line.text, { delivery: line.delivery, fps });
      const duration =
        line.duration !== undefined
          ? positiveFinite(line.duration, 'line.duration')
          : line.end !== undefined
            ? positiveFinite(line.end - start, 'line.end - line.start')
            : est.seconds;
      const end = start + duration;
      const cues = Array.isArray(line.cues)
        ? line.cues.map((c) => ({ ...c }))
        : textToVisemes(line.text, { start, duration, delivery: line.delivery });
      return {
        ...line,
        speakerName: castMap.get(line.actor).name,
        start,
        duration,
        end,
        words: est.words,
        cues,
      };
    })
    .sort((a, b) => a.start - b.start);

  const totalEnd = normalized.reduce((m, l) => Math.max(m, l.end + reactionDelay), 0);

  function activeSpeaker(time) {
    if (!Number.isFinite(time)) throw Error('Expected finite time');
    for (const line of normalized) {
      if (time >= line.start && time < line.end)
        return { phase: 'speaking', line, speaker: line.actor, listener: line.to ?? null };
    }
    for (const line of normalized) {
      if (breathLead > 0 && time >= line.start - breathLead && time < line.start)
        return { phase: 'breath', line, speaker: line.actor, listener: line.to ?? null };
    }
    for (const line of normalized) {
      if (reactionDelay > 0 && time >= line.end && time < line.end + reactionDelay)
        return { phase: 'reaction', line, speaker: line.actor, listener: line.to ?? null };
    }
    return { phase: 'silence', line: null, speaker: null, listener: null };
  }

  function actorPerformance(
    actorId,
    { mode = 'components', gazeMap = {}, baseMood, mouthLag = 0.055, muscleMix = 0.55 } = {},
  ) {
    if (!castMap.has(actorId)) throw Error('Unknown actor in actorPerformance: ' + actorId);
    const defaultMood = baseMood ?? castMap.get(actorId).baseMood ?? 'neutral';
    const ownLines = normalized.filter((l) => l.actor === actorId);
    const heardLines = normalized.filter(
      (l) => l.actor !== actorId && (l.to === undefined || l.to === actorId),
    );

    const beats = [{ at: 0, mood: defaultMood, amount: 0.5 }];
    const gaze = [[0, 0, 0]];
    const blinkCandidates = [];

    const gazeFor = (id) => {
      const pt = id ? gazeMap[id] : undefined;
      return Array.isArray(pt) && pt.length === 2 ? [pt[0], pt[1]] : [0, 0];
    };

    for (const line of ownLines) {
      const mood = line.mood ?? defaultMood;
      if (breathLead > 0 && line.start - breathLead > 0.04) {
        beats.push({
          at: line.start - breathLead,
          mood,
          amount: 0.55,
          set: { jawOpen: 0.09 },
        });
      }
      beats.push({ at: line.start, mood, amount: line.emphasis ?? 0.85 });
      beats.push({ at: line.end, mood, amount: 0.65 });
      if (line.to) {
        const [gx, gy] = gazeFor(line.to);
        gaze.push([Math.max(0.01, line.start - 0.12), gx, gy]);
        gaze.push([line.end, gx, gy]);
      }
      // Natural end-of-line release blink.
      blinkCandidates.push(line.end + 0.16);
    }

    for (const line of heardLines) {
      const reactAt = line.start + reactionDelay;
      const [gx, gy] = gazeFor(line.actor);
      gaze.push([reactAt, gx, gy]);
      gaze.push([line.end + reactionDelay, gx, gy]);
      if (line.listenerMood) {
        beats.push({ at: reactAt, mood: line.listenerMood, amount: 0.65 });
      }
      blinkCandidates.push(reactAt + 0.06);
    }

    // Periodic resting blinks across the scene duration.
    for (let t = blinkInterval * 0.7; t < Math.max(totalEnd, blinkInterval); t += blinkInterval) {
      blinkCandidates.push(t);
    }

    const avoidWindows = ownLines.map((l) => [l.start - 0.14, l.start + 0.22]);
    const blinks = [];
    for (const rawT of blinkCandidates.sort((a, b) => a - b)) {
      if (rawT < 0.25) continue;
      if (avoidWindows.some(([a, b]) => rawT >= a && rawT <= b)) continue;
      if (blinks.some((prev) => Math.abs(prev - rawT) < 0.55)) continue;
      blinks.push(rawT);
    }

    const speechCues = mergeNonOverlappingCues(ownLines.map((l) => l.cues));
    const speech = speechCues.length ? { cues: speechCues, start: 0, mode } : undefined;

    function emphasis(time) {
      if (!Number.isFinite(time)) throw Error('Expected finite time');
      const cur = activeSpeaker(time);
      const speaking = cur.phase === 'speaking' && cur.speaker === actorId;
      const breathInhale = cur.phase === 'breath' && cur.speaker === actorId;
      const listening = cur.phase === 'speaking' && cur.speaker !== actorId &&
        (cur.listener === null || cur.listener === actorId);

      let energy = 0;
      let headNod = 0;
      let browAccent = 0;
      if (speaking && cur.line) {
        const u = clamp01((time - cur.line.start) / Math.max(1e-4, cur.line.duration));
        const env = Math.sin(Math.PI * u);
        energy = clamp01((cur.line.emphasis ?? 0.75) * (0.45 + 0.55 * env));
        headNod = Math.sin(time * 5.2) * 0.04 * energy;
        browAccent = (0.5 + 0.5 * Math.sin(time * 3.8 + 0.6)) * energy * 0.35;
      } else if (listening && cur.line) {
        const elapsed = time - cur.line.start - reactionDelay;
        if (elapsed > 0) {
          energy = 0.25;
          headNod = Math.sin(elapsed * 2.4) * 0.02;
        }
      }
      const breathingAmp = speaking ? 0.0085 : breathInhale ? 0.014 : 0.0045;
      return {
        speaking,
        listening,
        energy,
        headNod,
        browAccent,
        breathingAmp,
        breathInhale,
        speakerId: cur.speaker,
        activeLine: cur.line,
      };
    }

    return {
      beats: strictlyIncreasing(beats),
      gaze: strictlyIncreasingGaze(gaze),
      blinks,
      ...(speech ? { speech } : {}),
      mouthLag,
      muscleMix,
      emphasis,
    };
  }

  function captions(opts = {}) {
    return dialogueToCaptions(normalized, fps, opts);
  }

  function audioStubs(fpsOverride = fps) {
    positiveFinite(fpsOverride, 'fps');
    return normalized.map((line) => ({
      actor: line.actor,
      to: line.to ?? null,
      startFrame: Math.round(line.start * fpsOverride),
      frames: Math.max(1, Math.ceil(line.duration * fpsOverride)),
      text: line.text,
      delivery: line.delivery ?? 'normal',
      bridge: line.bridge ?? null,
      role: 'dialogue',
    }));
  }

  return {
    lines: normalized,
    activeSpeaker,
    actorPerformance,
    captions,
    audioStubs,
  };
}
