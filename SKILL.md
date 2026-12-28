---
name: threejs-movie-studio
description: Create, direct, revise, render and review original animated films in editable Three.js code. Use for shorts, trailers, anime, cartoons, cinematic landscapes, documentaries, science films and series. Covers prompt-to-screenplay direction, Fountain export, dialogue scenes and previs visemes, blocking and action choreography, 180-degree camera coverage, BVH motion capture, natural human movement, foot planting, high-poly characters, fight choreography, anthropomorphic animation, full-body cutout reconstruction, procedural landscapes, Blender Cycles and NVIDIA OptiX, 4K path tracing, character sheet fitting, concept-guided facial animation, rigged GLB bust export, realistic faces, emotions, gaze, dialogue, lip sync, PBR materials, lighting, camera, physics, continuity, selective rerenders, frame review and MP4 delivery. Do not use for interactive Three.js web apps/games without a film timeline, or for editing existing live-action footage.
---

# Three.js Movie Studio 5.4

Work as a film director and a JavaScript animator. Use Three.js, a local browser and FFmpeg by default. Keep one timeline for the body, face, camera, light and sound. Build in the user's project, never in this installed folder.

## Start at the right point

Inspect the brief, available source material, existing project and prior decisions. On a new film, ask only about consequential choices still open. Prefer one short round of questions. A choice applies to this production. Do not infer a permanent preference from a previous film.

- What should the audience feel, who is it for, and which story, style or references should guide it?
- What should be delivered this time — treatment, boards, playable rough cut, individual scene, finished movie with source, series plan or a combination? Confirm runtime, aspect, language and spoken or silent treatment if material.
- Who decides when to proceed? Offer **autonomous**, **milestones** (story, look and pilot), **scene review**, or a custom mix. Agree on what needs review. Respect requested stops. When delegated, make reasonable choices and keep working.
- Ask about available assets, recurring cast, deadlines and quality versus render cost when these would change the approach. If the user delegates, use 24 fps, 16:9, a 640–960 px test and 1080p delivery as adaptable starting points. Make the runtime fit the brief.

For revisions, keep accepted decisions and unrelated shots intact. A request to change one camera needs no new creative interview.

For a critique, inspect the supplied video yourself. Start at the review steps below. Use source and measurements to investigate what the viewer sees. Leave the film intact when the user asks only for a review or a skill change.

## Turn a brief into a script

For a story brief, use the [Scripter prompt](assets/studio/SCRIPTER.md) yourself before building the scene. Apply the director's latest corrections. Match the requested genre through the characters' actions, costume and staging. Set appearance and exclusions explicitly. Do not carry props or wardrobe over from an unrelated template. Preserve the supplied script when the request concerns only rendering or another technical change.

For a new edit, write the script first, budget its frame counts and build the matching shot list — or run `npm run script:init -- screenplay.json` to scaffold `out/scripted-film.json`, captions, Fountain (`out/screenplay.fountain`), `out/sound-spot.json` and `out/dialogue-sheet.json` directly. For an existing edit, preserve the locked shot IDs and durations unless the director requests a recut. Write `screenplay.json` in the project and run `npm run script:check`. Review the resulting screenplay diagnostics (`dialogue-overflow`, `overlap`, `axis`), then translate the acting and event notes into real rig, camera and sound cues (`dialogue.js`, `choreography.js`, `frameShot`/`coveragePair`). For the full movie, pass `--notes out/script-cues.json` to `review.mjs` and compare each cue to its neighboring frames. The checker does not animate these cues. See [Screenwriting & dialogue](references/screenwriting.md), [Choreography & coverage](references/choreography.md) and [the worked example](assets/duel/screenplay.json). A request for a prompt alone should receive a self-contained prompt.

## Choose the workflow and starter

Pick the closest starter flag for `scripts/create.mjs` and read only the references relevant to the task.

| Goal | Starter flag | Key references |
| --- | --- | --- |
| Stylized film, dialogue, captions and audio | _(omit flag)_ | [Studio commands](references/studio.md), [Direction](references/direction.md), [Screenwriting & dialogue](references/screenwriting.md), [Animation](references/animation.md), [Sound](references/sound.md) |
| Human close-up, sheet fitting and GLB bust export | `--portrait` | [Faces, references and light](references/performance.md), [Character Studio](references/character-studio.md), [Hardware & preflight](references/studio-2.md) |
| Full-body animal/cutout rig, catch and 4K trace | `--performer` | [Performer workflow](references/performer.md), [Rendering options](references/rendering.md) |
| Multi-shot Rapier physics chain and rig review | `--dispatch` | [Physics and motion](references/physics.md), [Performer workflow](references/performer.md) |
| Human action, close combat and high-poly characters | `--duel` | [Choreography & coverage](references/choreography.md), [Human movement and detail](references/human-motion.md), [Realistic performance](references/realism.md), [Detail review](references/detail-review.md) |
| Procedural landscape, daylight and Cycles/OptiX | `--alpine` | [Outdoor cinematography](references/outdoor.md), [Rendering options](references/rendering.md) |

Always apply [Detail review](references/detail-review.md) before delivery, scaled to the deliverable.

## Direct the performer and look

For realistic human action and portraits, read [Realistic performance](references/realism.md). Fit profiles to a compatible facial rig and preserve blink, lip seal and jaw motion. Use synchronized sources when directing contact, inspect the solved wrists and feet, and evaluate cloth and hair from fixed-rate bakes. Inspect a close-up and a fast turn at delivery resolution with the final lens enabled. Retain asset credits with the output and distinguish captured motion from directed beats.

For a martial-arts duel, start with the unarmored `martial` costume. Keep the heads and lead hands visible. Choose armor only when it fits the brief. For full-body human action, use [Human movement and detail](references/human-motion.md). Start with `"human": { "motion": "natural", "detail": "high" }` in the film or shot for finished human close-ups and action. Use draft geometry for quick movement tests. Apply these controls in the duel, hiker and portrait starters. For imported rigs, wire the clip and plant helpers to the actual skeleton. Set the support foot, weight transfer and recovery first. Inspect floor contact, wrist turns, silhouette and frame-to-frame continuity before spending more polygons on a shot.

For character acting, close-ups, realistic materials or image-guided development, follow [Faces, references and light](references/performance.md). Match the requested style. For human leads, start with an expressive rig and inspect neutral, profile, blink and the hardest transition at the intended lens. Keep simplified characters expressive in their own visual language.

- Use supplied designs first. When a new character or mood needs visual development and images fit the brief, generate a consistent turnaround and acting or lighting sheet with available image generation. Compare actual rendered poses with the sheet. Keep reference art distinct from finished frames.
- For an image-led production, treat the character sheet as the identity reference and the concept frame as the shot reference. Use both to direct independent 3D geometry, rigging and lighting. See [working from a sheet and a concept](references/performance.md#work-from-a-character-sheet-and-a-concept-frame).
- For an upright animal, an original full-body performer, an image-derived prop or a physical catch, use the [performer workflow](references/performer.md). Compare front and rear cutouts, silhouette and joint weights in Rig review. Check the deformed mesh through the hardest elbow bend and weight shift. Direct the eyes, ears, muzzle, supporting feet and tail separately. Test prop contact with the actual rig. Use a concept for composition and lighting and compare key frames with the sheet.
- For a human sheet that suits the bundled portrait rig, use [Character Studio](references/character-studio.md) to measure the neutral front panel, extract editable expressions, preview the fitted head and export a rigged GLB bust. Keep a different supplied rig if it better represents the actor. Preserve source geometry, likeness limits and pose provenance in the handoff.
- On a new workstation run `npm run gpu` in the generated project before a long render. Verify the adapter actually used by the render and the encoder in its report. With NVIDIA hardware use the managed browser. Never silently substitute an integrated adapter for a requested dedicated one. See [hardware and render options](references/studio-2.md#choose-and-verify-hardware).
- For a catch, release, articulated machinery or a chain of impacts, use the [physics and motion workflow](references/physics.md). Separate authored acting from dynamic contacts. Test the moving handoff, planted feet, impact order and repeatability after seeking. Inspect both sides of each camera cut and the fastest motion in real time.
- Stage what the performer notices, where the eyes land and how the face and body respond. Animate lids, brows, cheeks, jaw, lips and breath on distinct timings. Preserve agreed identity, world scale, eyelines and emotional state across cuts.
- Prove the look in motion before scaling up. Improve geometry and rigging when silhouettes or expressions fail, texture and light when surfaces fail. For requested photographic fidelity, show the actual quality reached and identify any asset or renderer limits.
- For procedural outdoor scenes, native Cycles rendering, NVIDIA OptiX or linear OpenEXR output, use [Outdoor cinematography](references/outdoor.md). If the user requests no images, build the visible world from geometry, math and shaders. Do not add imported reference art, photographic textures or background plates. Keep internal verification frames separate from the requested deliverables.
- For cinematic environments, reference matching, ray tracing or engine choices, use [Rendering options](references/rendering.md). Default to WebGL for movies. WebGPU can trace a still or a short sequence and preserve unfiltered frames.
- For the integrated workflow, use [Studio 2 controls](references/studio-2.md). Run the actual film through preflight. Inspect the resulting frame events for skeletal drift, eye limits, rapid head turns, jaw overdrive and cut continuity. Resolve or explain each relevant warning. Review lighting proposals against a guide before adopting the changes. Compare adjacent lens samples and inspect unfiltered frames when noise reduction is used.

## Detail review is part of production

Use the [dedicated checks and measurement guide](references/detail-review.md) on every job, scaled to its deliverable. Take responsibility for inspecting the work. User checkpoints are for creative decisions. A successful encode, automated scan or attractive storyboard alone cannot establish visual quality.

- **Before building**, identify what the audience must notice, including small clues. Record world units, reference dimensions, contact points, material behavior, force or power source and persistent states. Define the exceptions that make the style work.
- **Before a long render**, prove scale side by side, materials under moving light, contact at the hardest action and continuity across a cut. Inspect a native-size detail and a moving test. Use `src/measure.js` on relevant risks. Resolve failures before multiplying them across shots.
- **On every edit**, inspect all shots and both sides of every cut. Check framing, acting, surface detail, grounded movement, secondary effects, sound timing and state changes independently. Step through fast actions and delicate interactions. Track minor findings with frame evidence.
- **Before delivery**, screen the actual encoded result at normal speed with sound where available. Use `npm run review -- "<export.mp4>"` on studio projects, examine the evidence and verify fixes on the new export. Report the scope of viewing and any gaps precisely. Never imply continuous viewing from sampled frames.

## Make the film

1. **Develop or ingest.** Follow [Direction and continuity](references/direction.md) for ideas, adaptations, genres and long-form work. Turn beats into shots with stable IDs, visible actions, time budgets and cut motivations. Preserve supplied dialogue and canon unless asked to adapt them. Skip already completed stages.
2. **Prove the look.** Choose a demanding moment. Build one reusable performer or focal object, its set and the camera. Use [Animation and cinematography](references/animation.md) for procedural modeling, motion, optional rigs and effects. Block silhouettes and eyelines before fine surface work. If the user wants boards only, deliver the requested boards and stop there.
3. **Set up editable source.** Preserve existing projects and conventions. For a new film, resolve this skill's directory from the loaded SKILL.md, pick a starter flag from the table above, and run `node "<skill-dir>/scripts/create.mjs" "<new-project>" [flag]`. All five starters include face, gaze and material helpers. Inside the new folder run `npm ci --ignore-scripts`, `npm test` and `npm run check`. See [Studio commands](references/studio.md). Replace sample cast, direction, stages, shot data and sound to fit the story. Remove unused example assets from the new project.
4. **Time the performance.** Use [Voices and sound](references/sound.md) for casting, dialogue, visemes, cues, effects and score. Lock actual line readings before polishing the face. Anchor speech and effects to shots. Keep voice identity and room perspective consistent. Respect silence.
5. **Screen a rough cut.** Run `npm run check`, `npm run boards` and `npm run render -- --width 960` as appropriate (`--codec hevc --bit-depth 10`, `--codec prores`, `--loudnorm`, `--jobs N` available). Review with `npm run review -- "<export.mp4>" --width 960` (optional `--compare baseline.mp4`). At each requested checkpoint present a concrete artifact, describe the open decision and wait for that decision. In autonomous mode, fix issues and proceed.
6. **Finish or revise.** Render per shot or sequence, reassemble and repeat the detail review on the final file. For in-scope fixes, correct the source, rerender affected shots and check each repair plus the adjoining cuts. Use [Studio commands](references/studio.md) for caching, verification and recovery. Save review status at sequence boundaries. Distinguish a pilot, a work in progress and a completed film.

## Delivery

Give the user direct paths to the requested outputs and editable project. Include the shortest useful replay or revision command. State any material defaults, missing audio, unverified details and unfinished sequences. Keep temporary captures, private voice data and caches out of portable deliveries. For another episode, retain the cast and world records and start a separate edit.
