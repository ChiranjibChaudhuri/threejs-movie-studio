import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { timeline } from './src/timeline.js';
import { estimateSpeechDuration, dialogueToCaptions } from './src/shared/dialogue.js';

const read = (path) => readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
const value = (s, label) => {
  if (typeof s !== 'string' || !s.trim()) throw Error('Missing ' + label);
  return s.trim();
};
function list(a, label) {
  if (!Array.isArray(a)) throw Error('Expected ' + label + ' array');
  return a;
}
function id(s, label) {
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(value(s, label))) throw Error('Bad ' + label);
  return s;
}

export function scriptPrompt(brief, film) {
  const instructions = read(new URL('./SCRIPTER.md', import.meta.url)).trimEnd();
  const sections = [instructions, '## Director’s brief', value(brief, 'brief')];
  if (film) {
    const { cuts, frames } = timeline(film);
    const rows = cuts.map(({ shot, start }) =>
      [shot.id, start, shot.frames, shot.stage, shot.beat ?? ''].join(' | '),
    );
    sections.push(
      '## Locked shot table',
      film.title +
        ' • ' +
        film.fps +
        ' fps • ' +
        frames +
        ' frames • ' +
        film.width +
        ' × ' +
        film.height,
      ['ID | First frame | Length | Stage | Current beat', ...rows].join('\n'),
    );
  }
  return sections.join('\n\n') + '\n';
}

export function scaffoldFilm(script, defaults = {}) {
  const title = value(script.title, 'title');
  const fps = script.fps ?? defaults.fps ?? 24;
  const width = script.width ?? defaults.width ?? 1920;
  const height = script.height ?? defaults.height ?? 1080;
  const seed = script.seed ?? defaults.seed ?? 1;
  const defaultStage = script.stage ?? defaults.stage ?? 'scene';
  const shotList = list(script.shots, 'shots');
  if (!shotList.length) throw Error('Screenplay requires at least one shot');

  const castNames = new Map(
    (Array.isArray(script.cast) ? script.cast : []).map((c) => [c.id, c.name ?? c.id]),
  );

  const shots = shotList.map((s) => {
    const out = {
      id: id(s.id, 'shot ID'),
      stage: s.stage ? id(s.stage, s.id + ' stage') : defaultStage,
      frames: s.frames,
      beat: s.beat ?? '',
    };
    if (!Number.isSafeInteger(out.frames) || out.frames <= 0)
      throw Error('Invalid frame count for shot ' + out.id);
    if (s.transition !== undefined) out.transition = structuredClone(s.transition);
    return out;
  });

  const baseFilm = {
    title,
    fps,
    width,
    height,
    seed,
    shots,
    audio: [],
    captions: [],
  };
  const plan = timeline(baseFilm);

  const dialogueEvents = [];
  for (const [i, s] of shotList.entries()) {
    const cutStart = plan.cuts[i].start;
    for (const e of Array.isArray(s.events) ? s.events : []) {
      if (e.kind === 'dialogue') {
        const est = estimateSpeechDuration(e.cue ?? '', { delivery: e.delivery, fps });
        const maxRemaining = Math.max(1, plan.frames - (cutStart + e.frame));
        const dur = Math.min(e.durationFrames ?? est.frames, maxRemaining);
        dialogueEvents.push({
          shot: s.id,
          frame: e.frame,
          durationFrames: dur,
          text: e.cue,
          actor: e.actor,
          speakerName: castNames.get(e.actor) ?? e.actor,
          delivery: e.delivery,
          offscreen: e.offscreen,
        });
      }
    }
  }

  const film = {
    ...baseFilm,
    captions: dialogueEvents.length
      ? dialogueToCaptions(dialogueEvents, fps, { minFrames: 1 }).map((cap) => {
          const cut = plan.cuts.find((c) => c.shot.id === cap.shot);
          const maxRemaining = Math.max(1, plan.frames - (cut.start + cap.frame));
          return { ...cap, frames: Math.min(cap.frames, maxRemaining) };
        })
      : [],
  };
  timeline(film);
  return film;
}

export function exportFountain(script, film) {
  const fps = film?.fps ?? script.fps ?? 24;
  const cast = new Map((script.cast ?? []).map((c) => [c.id, c.name ?? c.id]));
  const lines = [
    'Title: ' + (script.title ?? 'Untitled'),
    'Notes: ' + (script.premise ?? ''),
    '',
  ];
  let cursor = 0;
  let lastScene = null;
  for (const s of script.shots ?? []) {
    const sceneHeading = s.scene ?? (s.location ? 'INT./EXT. ' + s.location.toUpperCase() : null);
    if (sceneHeading && sceneHeading !== lastScene) {
      lines.push(sceneHeading.toUpperCase(), '');
      lastScene = sceneHeading;
    }
    const start = film
      ? (timeline(film).cuts.find((c) => c.shot.id === s.id)?.start ?? cursor)
      : cursor;
    lines.push(`/* ${s.id} · F${start}–${start + s.frames - 1} (${(s.frames / fps).toFixed(2)}s) */`);
    if (s.beat) lines.push(s.beat);
    if (s.acting) lines.push(s.acting);
    if (s.camera) lines.push('[' + s.camera + ']');
    lines.push('');

    for (const e of s.events ?? []) {
      const absF = start + e.frame;
      if (e.kind === 'dialogue') {
        const name = (cast.get(e.actor) ?? e.actor ?? 'SPEAKER').toUpperCase();
        const tag = e.bridge ? ` (${e.bridge.toUpperCase()})` : '';
        lines.push(`${name}${tag}`);
        const parens = [e.delivery, e.mood].filter(Boolean);
        if (parens.length) lines.push(`(${parens.join(', ')})`);
        lines.push(e.cue, '');
      } else {
        lines.push(`[F${absF} · ${e.kind}] ${e.cue}`, '');
      }
    }
    cursor = start + s.frames;
  }
  return lines.join('\n').trimEnd() + '\n';
}

export function compileScript(script, film) {
  const { cuts, frames } = timeline(film);
  const fps = film.fps;
  const notes = [
    '# ' + value(script.title, 'title'),
    value(script.premise, 'premise'),
    '## Visual continuity',
  ];
  if (!list(script.locks, 'locks').length) throw Error('Specify visual locks');
  notes.push(script.locks.map((s) => '- ' + value(s, 'visual lock')).join('\n'));
  if (list(script.assumptions, 'assumptions').length)
    notes.push(
      '## Assumptions',
      script.assumptions.map((s) => '- ' + value(s, 'assumption')).join('\n'),
    );
  const cast = new Map();
  for (const c of list(script.cast, 'cast')) {
    const key = id(c.id, 'cast ID');
    if (cast.has(key)) throw Error('Duplicate cast member ' + key);
    cast.set(key, value(c.name, 'name'));
    notes.push('## ' + c.name, value(c.look, 'appearance') + ' ' + value(c.intent, 'intent'));
  }
  if (list(script.shots, 'shots').length !== cuts.length)
    throw Error('Shot count differs from film.json');

  const review = { summary: script.premise, events: [] };
  const result = structuredClone(film);
  result.title = script.title;
  const warnings = [];
  const dialogueLines = [];
  const soundCues = [];
  const castStats = Object.fromEntries([...cast.keys()].map((k) => [k, { name: cast.get(k), lines: 0, words: 0, frames: 0 }]));
  const shotDurations = [];

  notes.push(
    '## Screenplay',
    frames + ' frames at ' + fps + ' fps. Frame numbers below refer to the finished edit.',
  );

  let previous;
  let prevSides = null;
  let spokenFrames = 0;

  for (const [i, s] of script.shots.entries()) {
    const { shot, start, end } = cuts[i];
    if (s.id !== shot.id || s.frames !== shot.frames)
      throw Error('Preserve shot ' + shot.id + ' and its ' + shot.frames + ' frames');
    const present = list(s.cast, s.id + ' cast');
    if (new Set(present).size !== present.length || present.some((k) => !cast.has(k)))
      throw Error(s.id + ' has invalid cast');
    for (const k of ['beat', 'acting', 'camera', 'in', 'out']) value(s[k], s.id + ' ' + k);
    if (previous && previous !== s.in)
      throw Error('Continuity break before ' + s.id + ' — expected ' + previous);
    previous = s.out;

    // Validate optional 5.4 shot screenSides and check 180-degree axis continuity.
    if (s.screenSides !== undefined) {
      if (!s.screenSides || typeof s.screenSides !== 'object' || Array.isArray(s.screenSides))
        throw Error(s.id + ' screenSides must be an object');
      for (const [actorId, side] of Object.entries(s.screenSides)) {
        if (!present.includes(actorId))
          throw Error(s.id + ' screenSides actor must be in shot cast: ' + actorId);
        if (!['left', 'right', 'center'].includes(side))
          throw Error(s.id + ' screenSides value must be left, right or center');
      }
      if (prevSides && !s.axisChange) {
        const order = { left: -1, center: 0, right: 1 };
        const shared = Object.keys(s.screenSides).filter((k) => Object.hasOwn(prevSides, k));
        for (let a = 0; a < shared.length; a++) {
          for (let b = a + 1; b < shared.length; b++) {
            const pA = shared[a];
            const pB = shared[b];
            const dPrev = order[prevSides[pA]] - order[prevSides[pB]];
            const dNow = order[s.screenSides[pA]] - order[s.screenSides[pB]];
            if (dPrev !== 0 && dNow !== 0 && Math.sign(dPrev) !== Math.sign(dNow)) {
              warnings.push({
                kind: 'axis',
                shot: s.id,
                frame: start,
                message: `180° axis flip between ${cast.get(pA)} and ${cast.get(pB)} entering ${s.id} without axisChange: true.`,
              });
            }
          }
        }
      }
      prevSides = s.screenSides;
    } else {
      prevSides = null;
    }

    result.shots[i].beat = s.beat;
    shotDurations.push(s.frames / fps);
    notes.push(
      '### ' + s.id + ' • F' + start + '–' + (end - 1),
      s.beat,
      s.acting,
      '*' + s.camera + '*',
    );

    let last = -1;
    const cues = [];
    for (const e of list(s.events, s.id + ' events')) {
      if (!Number.isInteger(e.frame) || e.frame < last || e.frame < 0 || e.frame >= s.frames)
        throw Error(s.id + ' invalid event frame ' + e.frame);
      last = e.frame;
      if (!['dialogue', 'action', 'sound', 'contact', 'effect'].includes(e.kind))
        throw Error(s.id + ' invalid event kind');
      if (
        (e.actor !== undefined || ['dialogue', 'contact'].includes(e.kind)) &&
        !present.includes(e.actor)
      )
        throw Error(s.id + ' event actor must be in shot cast');
      if (e.to !== undefined && !cast.has(e.to))
        throw Error(s.id + ' event listener must be in cast: ' + e.to);
      if (e.durationFrames !== undefined && (!Number.isSafeInteger(e.durationFrames) || e.durationFrames < 1))
        throw Error(s.id + ' event durationFrames must be a positive integer');
      if (e.bridge !== undefined && !['j-cut', 'l-cut'].includes(e.bridge))
        throw Error(s.id + ' event bridge must be j-cut or l-cut');

      const cueText = value(e.cue, 'cue');
      const absFrame = start + e.frame;
      // Preserve exact review.events shape for downstream tooling and tests.
      review.events.push({
        frame: absFrame,
        title: s.id + ' · ' + e.kind + (e.actor ? ' · ' + cast.get(e.actor) : ''),
        text: cueText + ' ' + s.acting,
        severity: 'Script cue',
      });
      cues.push(
        '- F' +
          absFrame +
          ' · ' +
          e.kind +
          (e.actor ? ' · ' + cast.get(e.actor) : '') +
          ' — ' +
          cueText,
      );

      if (e.kind === 'dialogue') {
        const est = estimateSpeechDuration(cueText, { delivery: e.delivery, fps });
        const durFrames = e.durationFrames ?? est.frames;
        const absEnd = absFrame + durFrames;
        spokenFrames += durFrames;
        if (absEnd > end && e.bridge !== 'l-cut') {
          warnings.push({
            kind: 'dialogue-overflow',
            shot: s.id,
            frame: absFrame,
            message: `${cast.get(e.actor)} dialogue ("${cueText}") needs ${durFrames} frames and overflows ${s.id} (ends F${end - 1}) without bridge: "l-cut".`,
          });
        }
        if (absEnd > frames) {
          warnings.push({
            kind: 'film-overflow',
            shot: s.id,
            frame: absFrame,
            message: `${cast.get(e.actor)} dialogue ("${cueText}") runs past the end of the film (F${frames - 1}).`,
          });
        }
        dialogueLines.push({
          shot: s.id,
          frame: absFrame,
          localFrame: e.frame,
          endFrame: absEnd,
          frames: durFrames,
          actor: e.actor,
          speakerName: cast.get(e.actor),
          to: e.to ?? null,
          text: cueText,
          words: est.words,
          delivery: e.delivery ?? 'normal',
          mood: e.mood ?? null,
          subtext: e.subtext ?? null,
          overlap: Boolean(e.overlap),
          bridge: e.bridge ?? null,
        });
        const stat = castStats[e.actor];
        stat.lines++;
        stat.words += est.words;
        stat.frames += durFrames;
        soundCues.push({
          role: 'dialogue',
          shot: s.id,
          frame: absFrame,
          frames: durFrames,
          actor: e.actor,
          bridge: e.bridge ?? null,
          cue: cueText,
        });
      } else if (e.kind === 'sound' || e.kind === 'contact') {
        soundCues.push({
          role: e.role ?? 'sfx',
          shot: s.id,
          frame: absFrame,
          frames: e.durationFrames ?? null,
          actor: e.actor ?? null,
          cue: cueText,
        });
      }
    }
    if (cues.length) notes.push(cues.join('\n'));
  }

  // Check overlapping dialogue lines across the entire edit.
  const sortedDlg = [...dialogueLines].sort((a, b) => a.frame - b.frame);
  for (let i = 1; i < sortedDlg.length; i++) {
    const prev = sortedDlg[i - 1];
    const curr = sortedDlg[i];
    if (curr.frame < prev.endFrame && !curr.overlap && !prev.overlap) {
      warnings.push({
        kind: 'overlap',
        shot: curr.shot,
        frame: curr.frame,
        message: `${curr.speakerName} overlaps ${prev.speakerName} at F${curr.frame} without overlap: true.`,
      });
    }
  }

  if (warnings.length) {
    notes.push(
      '## Script diagnostics',
      warnings.map((w) => `- **${w.kind}** (F${w.frame}, ${w.shot}): ${w.message}`).join('\n'),
    );
  }

  const totalSeconds = frames / fps;
  const totalWords = dialogueLines.reduce((acc, l) => acc + l.words, 0);
  const pacing = {
    totalFrames: frames,
    totalSeconds: +totalSeconds.toFixed(3),
    shotCount: cuts.length,
    minShotSeconds: +(Math.min(...shotDurations)).toFixed(3),
    avgShotSeconds: +(shotDurations.reduce((a, b) => a + b, 0) / shotDurations.length).toFixed(3),
    maxShotSeconds: +(Math.max(...shotDurations)).toFixed(3),
    dialogueLinesPerMin: totalSeconds > 0 ? +((dialogueLines.length / totalSeconds) * 60).toFixed(2) : 0,
    wordsPerMin: totalSeconds > 0 ? +((totalWords / totalSeconds) * 60).toFixed(2) : 0,
    silenceFraction: frames > 0 ? +(Math.max(0, 1 - spokenFrames / frames)).toFixed(3) : 1,
  };
  const captions = dialogueLines.length
    ? dialogueToCaptions(
        dialogueLines.map((l) => ({
          frame: l.frame,
          durationFrames: l.frames,
          text: l.text,
          actor: l.actor,
          speakerName: l.speakerName,
          delivery: l.delivery,
        })),
        fps,
      )
    : [];

  review.events.sort((a, b) => a.frame - b.frame);
  const soundSpot = { title: script.title, fps, totalFrames: frames, cues: soundCues };
  const dialogueSheet = {
    title: script.title,
    fps,
    totalWords,
    lines: dialogueLines,
    castStats,
    captions,
    warnings,
  };
  const diagnostics = {
    warnings,
    pacing,
    dialogueSummary: { lines: dialogueLines.length, words: totalWords },
  };
  const fountain = exportFountain(script, result);

  return {
    film: result,
    review,
    markdown: notes.join('\n\n') + '\n',
    diagnostics,
    soundSpot,
    dialogueSheet,
    fountain,
  };
}

function writeOutputs(result) {
  writeFileSync('out/screenplay.md', result.markdown);
  writeFileSync('out/script-cues.json', JSON.stringify(result.review, null, 2) + '\n');
  writeFileSync('out/scripted-film.json', JSON.stringify(result.film, null, 2) + '\n');
  writeFileSync('out/sound-spot.json', JSON.stringify(result.soundSpot, null, 2) + '\n');
  writeFileSync('out/dialogue-sheet.json', JSON.stringify(result.dialogueSheet, null, 2) + '\n');
  writeFileSync('out/screenplay.fountain', result.fountain);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...args] = process.argv.slice(2);
  const film = () => JSON.parse(read('film.json'));
  mkdirSync('out', { recursive: true });
  if (command === 'prompt') {
    const fresh = args[0] === '--new';
    if (fresh) args.shift();
    const brief = args[0] === '--file' ? read(args[1]) : args.join(' ');
    writeFileSync('out/scripter-prompt.md', scriptPrompt(brief, fresh ? null : film()));
    console.log('Prepared out/scripter-prompt.md for the writing agent.');
  } else if (command === 'compile') {
    const result = compileScript(JSON.parse(read(args[0] ?? 'screenplay.json')), film());
    writeOutputs(result);
    console.log(
      'Checked ' +
        result.film.shots.length +
        ' shots (' +
        result.diagnostics.warnings.length +
        ' warnings). See out/screenplay.md, out/screenplay.fountain, out/scripted-film.json, out/script-cues.json, out/sound-spot.json and out/dialogue-sheet.json. The source film is unchanged.',
    );
  } else if (command === 'init') {
    const script = JSON.parse(read(args[0] ?? 'screenplay.json'));
    const baseFilm = existsSync('film.json') && args[1] === '--from-film' ? film() : scaffoldFilm(script);
    const result = compileScript(script, baseFilm);
    writeOutputs(result);
    console.log(
      'Scaffolded ' +
        result.film.shots.length +
        ' shots (' +
        result.diagnostics.pacing.totalFrames +
        ' frames, ' +
        result.diagnostics.warnings.length +
        ' warnings) into out/scripted-film.json and companion sheets.',
    );
  } else throw Error('Use prompt [--new] BRIEF, compile [screenplay.json], or init [screenplay.json]');
}
