import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { timeline } from './src/timeline.js';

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

export function compileScript(script, film) {
  const { cuts, frames } = timeline(film);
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
  notes.push(
    '## Screenplay',
    frames + ' frames at ' + film.fps + ' fps. Frame numbers below refer to the finished edit.',
  );
  let previous;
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
    result.shots[i].beat = s.beat;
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
      review.events.push({
        frame: start + e.frame,
        title: s.id + ' · ' + e.kind + (e.actor ? ' · ' + cast.get(e.actor) : ''),
        text: e.cue + ' ' + s.acting,
        severity: 'Script cue',
      });
      cues.push(
        '- F' +
          (start + e.frame) +
          ' · ' +
          e.kind +
          (e.actor ? ' · ' + cast.get(e.actor) : '') +
          ' — ' +
          value(e.cue, 'cue'),
      );
    }
    if (cues.length) notes.push(cues.join('\n'));
  }
  review.events.sort((a, b) => a.frame - b.frame);
  return { film: result, review, markdown: notes.join('\n\n') + '\n' };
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
    writeFileSync('out/screenplay.md', result.markdown);
    writeFileSync('out/script-cues.json', JSON.stringify(result.review, null, 2) + '\n');
    writeFileSync('out/scripted-film.json', JSON.stringify(result.film, null, 2) + '\n');
    console.log(
      'Checked ' +
        result.film.shots.length +
        ' shots. See out/screenplay.md, out/scripted-film.json and out/script-cues.json. The source film is unchanged.',
    );
  } else throw Error('Use prompt [--new] BRIEF or compile [screenplay.json]');
}
