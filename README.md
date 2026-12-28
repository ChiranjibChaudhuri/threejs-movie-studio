# Three.js Movie Studio

[![Studio verification](https://github.com/ChiranjibChaudhuri/threejs-movie-studio/actions/workflows/studio.yml/badge.svg?branch=main)](https://github.com/ChiranjibChaudhuri/threejs-movie-studio/actions/workflows/studio.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Make animated short films in editable Three.js projects. Direct a performance, scrub the camera move in a browser, then render a frame at a time to MP4. Use the [agent skill](SKILL.md) or run the same tools from a terminal.

## Render your first shot

Install Node.js 22 or later, npm, Chrome or Edge, and FFmpeg with `libx264` and `ffprobe` on your PATH. Run these commands from the folder where you want to work. The generator creates a new project beside the repository.

```sh
git clone https://github.com/ChiranjibChaudhuri/threejs-movie-studio.git
node threejs-movie-studio/scripts/create.mjs "First Hike" --alpine
cd "First Hike"
npm ci --ignore-scripts
npm run check
npm run preview
```

Press Ctrl+C to stop the preview. In the same project, render a small copy and check the encoded frames.

```sh
npm run render -- --width 960
npm run review -- out/film-960x540.mp4 --width 960
```

For a first edit, change the sun's `elevation` in `film.json` under `shots[0].daylight`. Run `npm run boards -- --width 960` to inspect the new shadows. The original stage, materials and animation stay editable in `src/`.

## Pick a starter

Pass one flag after the new folder name. Each starter includes its own shot list, source files and tests.

| Flag | Example | What to explore |
| --- | --- | --- |
| Omit the flag | Pip in the meadow | [Shot timing, captions and sound](references/studio.md) with AI-generated dialogue and ambience |
| `--portrait` | Rowan | [Facial acting](references/character-studio.md), gaze, expressions and character sheets |
| `--performer` | Fern | [Full-body rigging](references/performer.md), front and rear views, and a physical catch |
| `--dispatch` | The sorting machine | [Rapier physics](references/physics.md), contacts and continuity across five shots |
| `--duel` | Ember and Tide | [Human movement and character geometry](references/human-motion.md), planted feet, impact timing, boxing capture, deforming limbs and expressive faces |
| `--alpine` | Spring Passage | [Procedural daylight](references/outdoor.md), terrain, wind and a hiker's foot placement |

### From a brief to a screenplay

The [Scripter prompt](assets/studio/SCRIPTER.md) turns a brief into visual constraints, character actions, camera directions and timed events. A generated duel project contains an [example brief](assets/duel/brief.md) and [matching screenplay](assets/duel/screenplay.json). Run the following commands in the project.

```sh
npm run script -- --file brief.md
npm run script:check
```

The first command prepares `out/scripter-prompt.md` for a writing agent, including the current edit. It makes no external AI calls. Use `npm run script -- --new "Write a 30-second chase through a flooded courtyard"` to omit the current shot table. Save the agent's JSON as `screenplay.json`. For a new edit, create matching shots in `film.json` before checking.

The checker validates against the film, writes a readable `out/screenplay.md` and writes a proposed `out/scripted-film.json` with the new title and beats. Your original project remains intact. Stage code still directs the cameras, animation and effects. The scene and sound notes guide those edits. After a full render, use `npm run review -- out/film-1920x1080.mp4 --notes out/script-cues.json` with your output name to see each planned event beside the surrounding frames.

### Script, dialogue and choreography in 5.4

Studio 5.4 expands the filmmaking pipeline with pure-JS, seek-deterministic modules (zero new dependencies):

- **Screenplay & diagnostics (`scripter.mjs`):** `npm run script:init -- screenplay.json` scaffolds `out/scripted-film.json` with captions directly from a standalone script; both `script:check` and `script:init` also export `out/screenplay.fountain`, `out/sound-spot.json` and `out/dialogue-sheet.json` while warning on dialogue overflows, speaker overlaps and 180-degree axis flips.
- **Dialogue direction (`src/shared/dialogue.js`):** `estimateSpeechDuration()`, previs `textToVisemes()`, `dialogueToCaptions()` and `dialogueScene()` coordinate speaking breath leads, listener reactions, gaze shifts and natural blinks; `performance.js` adds `determination`, `skepticism` and `awe`.
- **Choreography & camera coverage (`src/shared/choreography.js`, `src/shared/camera.js`):** `blockingTrack()` (with `plantedMotion`-compatible `footContacts()`), 5-phase `actionSequence()` with `hitstop` and `reactionTrack()`, ensemble `formation()`, `checkLineOfAction()`, `checkBlocking()`, `frameShot()`, `coveragePair()`, `dollyZoomFocal()`, `cameraProject()` and sub-frame-safe `cameraRig` impulses.

See [Screenwriting & dialogue](references/screenwriting.md) and [Choreography & coverage](references/choreography.md) for worked examples.

### Human action in 5.3

```sh
node threejs-movie-studio/scripts/create.mjs "Fight study" --duel
cd "Fight study"
npm ci --ignore-scripts
npm run check
npm run preview
```

The 18-second duel uses two distinct facial contours fitted from 3D scans, expression-driven shading, opponent tracking, a moving shoulder rig, and simulated belts, head ties and hair guides. A synchronized two-person hand contact drives the parry. The remaining action blends solo boxing capture with directed choreography. The WebGL2 camera integrates motion blur and depth of field before the duel's final grade.

The [realism guide](references/realism.md) explains scan import, paired takes, skin diffusion and the fixed-rate cloth solver. Run `node studio.mjs render --shot Parry --width 1280` for a sample. Use `--draft` for a faster pass. The [asset notices](NOTICES.md) identify the performance and character sources.

The duel, hiker and portrait starters enable `"human": { "motion": "natural", "detail": "high" }` in `film.json`. Override either property on a single shot. Use `draft` for faster geometry previews. The [motion guide](references/human-motion.md) covers imported clips, retiming, contact reports and matching the original mesh budget.

## Rendering options

WebGL handles previews and standard exports. Run `npm run gpu` to see which adapter the browser uses. [WebGPU path tracing](references/rendering.md) requires compatible hardware and extra dependencies. The optional [Blender Cycles bridge](references/outdoor.md) supports the alpine stage and other scenes built for its material and animation format. It does not convert arbitrary shaders or every starter.

## Use with a coding agent

Place the repository with `SKILL.md` at its root and keep the entire folder together:

- **Codex:** `~/.codex/skills/threejs-movie-studio/`
- **Claude Code:** `~/.claude/skills/threejs-movie-studio/`
- **Antigravity / workspace:** `.agents/skills/threejs-movie-studio/` or `~/.gemini/config/skills/threejs-movie-studio/`

Start a new session and ask the agent to use `threejs-movie-studio` to make a film in a separate working directory. The terminal workflow above also works without an agent.

## License

The original code and documentation use the [MIT License](LICENSE). See [media and dependency notices](NOTICES.md) for the CC0 avatar, character art and sample audio. New projects include both files.
