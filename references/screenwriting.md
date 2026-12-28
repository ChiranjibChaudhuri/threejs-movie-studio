# Screenwriting, dialogue and subtext

Use this guide when turning a story brief into a shootable `screenplay.json`, writing multi-character dialogue scenes, or checking pacing and continuity before animating.

## Build the dramatic spine

Every compelling scene — silent or spoken, 10 seconds or 10 minutes — turns on five visible anchors:

1. **Want** — what the protagonist tries to achieve right now, expressed as an observable action.
2. **Obstacle** — who or what pushes back in the same physical space.
3. **Tactic shift / choice** — the moment the first approach fails and the character visibly decides to try another.
4. **Turn** — the beat where power, knowledge or emotion reverses polarity.
5. **Final image** — one frame that holds the consequence without needing narration.

Start scenes late (as action or tension begins) and leave once the turn lands. Work backward from the final image: cut any beat that neither causes the turn nor clarifies what is at stake.

## Write dialogue for the screen

- **Subtext over exposition:** characters rarely state their feelings straight out. Let a gesture, gaze shift, or hesitation contradict or sharpen the line.
- **Give each voice a cadence:** contrast sentence length, interruptions, pauses and diction across speakers so lines remain distinct even with names hidden.
- **Budget breath and silence:** speak the line aloud or measure it with `estimateSpeechDuration(text, { wpm, delivery, fps })`. Leave room before stressed words for an inhale and after a turn for the listener's reaction (`reactionDelay`).
- **Use audio bridges intentionally:** mark `"bridge": "j-cut"` when incoming speech/sound enters before the picture cut, and `"bridge": "l-cut"` when a line carries cleanly past the cut.

## Scripter workflow

Run these commands inside a generated project:

```sh
npm run script -- --file brief.md         # writes out/scripter-prompt.md
npm run script:check                      # validates screenplay.json against film.json
npm run script:init -- screenplay.json    # scaffolds out/scripted-film.json from scratch
```

In addition to `out/screenplay.md`, `out/scripted-film.json` and `out/script-cues.json`, the compiler writes:

- **`out/screenplay.fountain`** — industry-standard Fountain text with scene headings, character blocks, parentheticals and frame timing notes.
- **`out/sound-spot.json`** — ordered spotting list for dialogue, SFX, ambience and J/L-cut bridges.
- **`out/dialogue-sheet.json`** — per-line duration estimates, cast word counts, auto-wrapped captions and diagnostic warnings.

Diagnostics check four common filmmaking mistakes without touching `review.events`:

- `dialogue-overflow` — a spoken line runs past the shot's last frame without `"bridge": "l-cut"`.
- `film-overflow` — a spoken line runs past the end of the film.
- `overlap` — two lines collide in time without `"overlap": true`.
- `axis` — `screenSides` flip a pair of actors left↔right across consecutive shots without `"axisChange": true`.

## Direct multi-character dialogue in code

Use `src/shared/dialogue.js` to coordinate speaking, listening, blinking and captions on the shared timeline:

```js
import { dialogueScene, estimateSpeechDuration } from '../shared/dialogue.js';
import { faceTrack } from '../shared/performance.js';

const scene = dialogueScene({
  cast: [
    { id: 'A', name: 'Mara', baseMood: 'determination' },
    { id: 'B', name: 'Oren', baseMood: 'skepticism' },
  ],
  lines: [
    {
      actor: 'A',
      to: 'B',
      start: 0.8,
      text: 'The foghorn buys us two minutes.',
      mood: 'determination',
      listenerMood: 'concern',
    },
    {
      actor: 'B',
      to: 'A',
      start: 3.4,
      text: 'Then we leave now.',
      mood: 'skepticism',
      delivery: 'urgent',
    },
  ],
  fps: 24,
});

const maraFace = faceTrack(scene.actorPerformance('A', { gazeMap: { B: [0.32, 0] } }));
const orenFace = faceTrack(scene.actorPerformance('B', { gazeMap: { A: [-0.32, 0] } }));
const captions = scene.captions({ maxChars: 42, minFrames: 18 });
```

> **Previs vs. final lip sync:** `textToVisemes()` is a deterministic English/Latin-script grapheme heuristic for silent passes, blocking and timing previews. For final spoken delivery, replace `line.cues` with real forced phoneme alignment (for example from Rhubarb on the dry recorded WAV). See [Sound](sound.md).

## Check before animating

- Verify `out/dialogue-sheet.json` words-per-minute and `silenceFraction` match the genre (fast banter vs. quiet alpine tension).
- Confirm every `dialogue` event has an actor who is present in the shot's `cast`, a clear listener (`to`), and a readable emotional transition across the beat.
- Pass `--notes out/script-cues.json` to `npm run review` after rendering to inspect each scripted cue alongside neighboring frames.
