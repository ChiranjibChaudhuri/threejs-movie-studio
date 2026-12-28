# Studio commands and project contract

The copy created by `scripts/create.mjs` is a standalone Node project. Paths below are relative to that copy. Locate this skill from the loaded `SKILL.md` path (for example under `~/.codex/skills/`, `~/.claude/skills/`, `~/.gemini/config/skills/` or workspace `.agents/skills/`). Use the host's own tools for questions, file operations and previews.

Use `--duel` for [articulated human action, high-detail geometry and contact checks](human-motion.md). It includes two original characters and a continuous 15-shot fight.

## Start or resume

Use Node 22 or newer, npm, desktop Chrome or Edge, and FFmpeg with libx264 plus ffprobe on PATH. Check installed executables before installing anything. When an experimental Node causes errors, use a stable installed version for that shell only. On PowerShell use `npm.cmd` if script execution is restricted. Quote paths containing spaces.

```sh
node "<skill-dir>/scripts/create.mjs" "Night Flight"
cd "Night Flight"
npm ci --ignore-scripts
npm test
npm run check
npm run preview
```

Use a new folder. The creator refuses to overwrite existing work. For an existing generated film, change to its folder directly. The project pins Three.js, playwright-core and Rapier. If neither a system browser nor a compatible cached Chromium is available, `npx playwright-core install chromium` supplies the capture browser. No CDN or local database is required.

Each starter includes the Studio `LICENSE` and `NOTICES.md`. Keep both with editable source deliveries. For a portrait project keep `reference/Avatar-license.md` with the bundled model. Check rights for any media you add to the film.

Preview serves on an ephemeral loopback port. Use the managed window on NVIDIA systems or open the printed URL on other machines. Play, select a shot, scrub or use CC. Stop with Ctrl+C. Edits to the manifest and source reload automatically. Restart the preview after replacing an audio file in place. Preview uses the audio clock and may drop display frames on a slow machine. Frame capture evaluates each index separately. A preview from a remote device needs separate hosting authorization.

## Human close-up and visual comparison

Use `node "<skill-dir>/scripts/create.mjs" "Fern Express" --performer` for [full-body character animation, a physics bake and 4K path tracing](performer.md). The GLB and motion are included. Reconstruction and rewriting the directed bounce require the optional forge install. The base install supports free motion and the full [five-shot physics example](physics.md) via `--dispatch`. Use `--alpine` for the [procedural mountain trek, shared WebGL/WebGPU daylight stage and optional Cycles bridge](outdoor.md).

Use `node "<skill-dir>/scripts/create.mjs" "Portrait Study" --portrait` with a fresh folder to start with the five-second silent scene *The Return*. Install and run the same commands as above. The sample includes a CC0 actor, a generated design sheet, source notice and editable performance keys. The default starter keeps the ten-second robot scene and its audio. See [Faces, references and light](performance.md) before adapting either.

For portrait projects, open **Character Studio** in the screening room to inspect the actor and export the fitted rig. For new turnarounds or acting panels see [fitting and expression capture](character-studio.md). The saved example does not require the optional detector.

Any shot may include `"study":{"reference":"Acting.png","frames":[9,53,109]}`. Put that still directly in the project's `reference/` folder. Use a PNG, JPEG or WebP with a simple filename. Select one to six zero-based local frames inside the shot. Run `npm run check` and `npm run boards -- --width 1280`. Open `out/boards-.../<id>-study.jpg` for the reference and square center crops, and `<id>-f<frame>.png` for the uncropped compositions. For off-center subjects judge the full frames. Reference files stay outside the preview server. The review sheet embeds the image, so restrict its distribution accordingly.

## Edit

See [Studio 2 controls](studio-2.md) for the shot settings, automatic lighting comparison, quality reports and path-traced sequences. Preview uses one instantaneous sample. Use boards and render for the final lens treatment. A successful board rebuild moves the prior snapshot to private `out/history/`. Deliver only the intended files in the current snapshot and check its manifest first. Never distribute the whole output folder.

`film.json` contains title, positive integer fps up to 120, even width and height, nonnegative seed, and an ordered array of shots. Each shot has a unique stable `id`, `stage`, integer `frames` and optional `offset` in frames, plus optional `fadeIn`/`fadeOut` (frames), `transition` (`{"type":"dissolve"|"fadeblack","frames":N}` on shots after the first) and `grade` (exposure, contrast, saturation, temperature, tint, lift/gamma/gain, vignette, grain, bloom, ao). Optional top-level `graphics` declares `title`, `lowerThird` or `card` overlays (with optional vertical position `y` in `[0.05, 0.95]`) rendered identically in preview and capture. Optional `captions[].speaker` records speaker IDs. Optional `audioMaster` configures loudness normalization (`{"lufs":-16,"truePeak":-1.5}`). Preview hot-reloads on edits to `film.json` and `src/` while preserving the current frame, and provides SMPTE timecode, live 35mm-equivalent focal length, guides, drag-orbit toggle (`Orbit`), clay/wireframe/unlit shading overrides, a local reference wipe slider, camera JSON copy (`Copy cam`) and live frame timing.

- Each `src/stages/<stage>.js` exports `build({renderer,width,height,seed,fps})`. It may be async. Return `{draw,dispose}`. Build once per active stage. Await model, shader, font and texture readiness. Release GPU resources when switching. The sample lives in `meadow.js`.
- `draw({shot,frame,fps,t,time,u})` must fully pose the scene and render the camera. Local frame is zero-based. `t = frame / fps`, `time = (offset + frame) / fps` and `u` spans 0 through 1 including both endpoints for multi-frame shots. Use `time` across camera cuts within a continuous action. Update the explicit offsets after retiming such action. Use `t` for shot-local cues and `u` for camera easing. Always reset camera, uniforms, visibility and actor properties. No incremental transforms, wall clock, unseeded randomness or load-order timing.
- Keep common JS in `src/shared/`. Put local textures, approved GLBs and other public visual inputs in `media/`, served as `/media/...`. Use `three` and `three/addons/...` module imports. Keep each stage entry self-contained except for shared modules. For stage-specific geometry changed in one shot, use a per-shot setting or a separate stage.
- Store audio under `audio/`. It is mixed by FFmpeg. See [Sound](sound.md). Keep notes, original manuscripts and private files outside served directories. Keep the lockfile current when changing dependencies.

## Render and revise

| Command | Key flags | Purpose |
| --- | --- | --- |
| `npm run gpu` | `--gpu auto\|nvidia\|default\|software`, `--software` | Report WebGL2/WebGPU adapters in `out/gpu.json` |
| `npm run check` | `--width N`, `--shot ID` | Validate manifest, assets, stage checks and write `out/check-*.json` |
| `npm run script:init` | `screenplay.json` | Scaffold `out/scripted-film.json`, Fountain, spotting and dialogue sheets from a standalone script |
| `npm run script:check` | `screenplay.json` | Validate `screenplay.json` against `film.json` and emit diagnostics and companion sheets |
| `npm run bake` | `--script path`, `--force` | Run physics/cloth bake scripts in `src/bakes/` and emit `.foley.json` collision cues |
| `npm run preview` | `--width N`, `--serve-only`, `--port N`, `--gpu`, `--software` | Open local screening room (and Rig review / Character Studio) |
| `npm run boards` | `--width N`, `--shot ID`, `--draft`, `--exr`, `--gpu`, `--software` | Capture in/mid/out stills, study sheets and linear EXRs |
| `npm run match` | `--shot ID`, `--width N`, `--gpu`, `--software` | Bounded lighting (`key`/`fill`/`rim`) or daylight (`power`/`sky`/`exposure`) search against `study.zones` |
| `npm run render` | `--width N`, `--shot ID`, `--draft`, `--force`, `--gpu`, `--software`, `--codec h264\|hevc\|prores`, `--bit-depth 8\|10`, `--loudnorm`, `--jobs N`, `--encoder auto\|nvenc\|x264` | Stream raw RGBA/PNG shots (optionally parallel) to cached video with fades/transitions, graphics and mixed audio/SRT |
| `npm run trace` | `--shot ID`, `--frame N`, `--count N`, `--width N`, `--samples N`, `--bounces N`, `--tiles N`, `--denoise`, `--temporal`, `--sharp`, `--resume`, `--force`, `--gpu`, `--encoder` | Optional WebGPU path-traced proof still or sequence |
| `npm run cycles` | `--shot ID`, `--frame N`, `--frames a,b`, `--count N`, `--width N`, `--samples N`, `--bounces N`, `--shutter-samples N`, `--device OPTIX\|CPU`, `--exr`, `--aov`, `--raw`, `--resume`, `--blender PATH`, `--encoder` | Optional Blender Cycles render (multi-shot, textured PBR, multi-light or daylight `buildWorld()` stages) |
| `npm run review -- "<mp4>"` | `--film`, `--width N`, `--shot ID`, `--notes cues.json`, `--out dir`, `--srt file`, `--compare baseline.mp4` | Decode, scan, optional SSIM/PSNR visual diff, and build HTML picture review with stills |

Pass CLI flags after `--` when running through npm (e.g. `npm run render -- --width 960`).

```sh
npm run boards
npm run render -- --shot S01-020 --width 640
npm run render -- --width 960
npm run render
```

- `boards` writes in, mid and out PNGs per shot and labeled JPEG review sheets in `out/boards-...`. Inspect all three poses and any important contact frames between them. `--width` scales dimensions while preserving aspect to the nearest even height.
- `render` streams RGBA or PNG frames into per-shot video under `out/cache/`. A straight cut joins cached video directly. A dissolve or fade through black re-encodes the joined picture. Each transition overlaps the adjacent shots by its frame count, so three eight-frame shots with one three-frame dissolve produce 21 frames. Shot-relative audio and captions follow the overlapping start times. A shot’s incoming and outgoing overlaps must fit within its duration. Final names include the width and height, e.g. `out/film-1920x1080.mp4` and optional matching SRT. `--shot` creates a trimmed review file with rebased audio and captions. Rerun the full command after approval to rebuild the master. Version named deliveries before overwriting them.
- At the same resolution, completed shots are reused after interruption. The key includes shot JSON, its stage file, shared source, media, renderer code, lockfile, seed, fps, dimensions, browser version, reported adapter, available driver details and video encoder. Editing a shot parameter affects that shot. A stage edit affects its users. Shared source and media edits invalidate all. Audio and caption changes remix without invalidating cached picture. Use `--force` for corrupted files, unreported graphics driver changes, external dependencies or an intentional fresh render. A shot in progress restarts at frame zero.
- For headless WebGL errors try `npm run boards -- --software` and use the same flag for rendering if needed. For out-of-memory failures, reduce draft width, texture size, instances or shadow resolution and dispose inactive stages. Avoid concurrent writers to the same project output. A runtime exception or shader failure must be fixed before continuing.

## Larger productions

Use one project per sequence or episode for large assets or many audio inputs, with stable shared modules and versioned cast data. Measure a representative shot to estimate render time, disk and peak memory. Keep a ledger of completed frame ranges, source versions and review status. One huge audio filter graph can exceed command length or memory limits. Consolidate approved stems per sequence first.

For a feature master, use the same frame rate, resolution, color pipeline and encoder settings across sequences. Assemble silent chunks in edit order in a generated FFmpeg concat list. Use validated relative paths from the sequence caches, a lossless continuous audio master and captions shifted by accumulated frame counts. Mux once to avoid AAC padding at every join. Check intentional audio bridges and boundary frames. Do not assume that a short test establishes feature-length performance.

## Verify

Follow [the detail review](detail-review.md) for visual and motion checks. In a generated project, run `npm run review -- "out/film-1920x1080.mp4"` with the actual export path. Add `--width 960` for a 960 px draft and `--shot S01-010` for a single-shot export. Inspect the linked HTML, open stills at native size and play the movie. A zero exit status only covers stream and timing checks. For other projects or manual diagnostics use the following commands.

```sh
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,nb_frames,duration,sample_rate -of json out/film-1920x1080.mp4
ffmpeg -v error -i out/film-1920x1080.mp4 -f null -
```

Compare video frames to the sum of shot frames and duration to frames divided by fps. Validate resolution, stream presence, full decoding and caption timings. Inspect the first and last frame, both sides of cuts, an action extreme, a blink and a stressed word. Check for clipping, broken silhouettes, slipping contacts, repeated frames, blank loads and lost props. Listen to the actual final mix when possible. If playback is unavailable, report that limitation and measure levels and silences.
