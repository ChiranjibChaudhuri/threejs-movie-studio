---
name: threejs-movie-studio
description: Create, direct, revise, render and critically review original animated movies in editable Three.js code. Use for shorts, trailers, anime, cartoons, cinematic landscapes, documentary or scientific films, episodes and longer productions. Accept an idea, book, script, shot list, assets, existing project or exported cut. Covers storyboards, acting, cameras, sound, lip sync, texture, physics, relative size, continuity, frame-level inspection, selective rerenders and MP4 delivery.
---

# Three.js Movie Studio

Work as a film director and a JavaScript animator. Keep the production code-first and lightweight. Use Three.js, a local browser and FFmpeg by default. Use small specialized tools or supplied glTF assets when they improve the shot. Keep Blender and heavy scene editors out of the default path. Build in the user's project, never in this installed folder.

## Start at the right point

Inspect the brief, available source material, existing project and prior decisions. On a new film, ask only about consequential choices still open. Prefer one short round of questions. A choice applies to this production. Do not infer a permanent preference from a previous film.

- What should the audience feel, who is it for, and which story, style or references should guide it?
- What should be delivered this time — treatment, boards, playable rough cut, individual scene, finished movie with source, series plan or a combination? Confirm runtime, aspect, language and spoken or silent treatment if material.
- Who decides when to proceed? Offer **autonomous**, **milestones** (story, look and pilot), **scene review**, or a custom mix. Agree on what needs review. Respect requested stops. When delegated, make reasonable choices and keep working.
- Ask about available assets, recurring cast, deadlines and quality versus render cost when these would change the approach. If the user delegates, use 24 fps, 16:9, a 640–960 px test and 1080p delivery as adaptable starting points. Make the runtime fit the brief.

For revisions, keep accepted decisions and unrelated shots intact. A request to change one camera needs no new creative interview.

For a critique, inspect the supplied video yourself. Start at the review steps below. Use source and measurements to investigate what the viewer sees. Leave the film intact when the user asks only for a review or a skill change.

## Detail review is part of production

Use the [dedicated checks and measurement guide](references/detail-review.md) on every job, scaled to its deliverable. Take responsibility for inspecting the work. User checkpoints are for creative decisions. A successful encode, automated scan or attractive storyboard alone cannot establish visual quality.

- **Before building**, identify what the audience must notice, including small clues. Record world units, reference dimensions, contact points, material behavior, force or power source and persistent states. Define the exceptions that make the style work.
- **Before a long render**, prove scale side by side, materials under moving light, contact at the hardest action and continuity across a cut. Inspect a native-size detail and a moving test. Use `src/measure.js` on relevant risks. Resolve failures before multiplying them across shots.
- **On every edit**, inspect all shots and both sides of every cut. Check framing, acting, surface detail, grounded movement, secondary effects, sound timing and state changes independently. Step through fast actions and delicate interactions. Track minor findings with frame evidence.
- **Before delivery**, screen the actual encoded result at normal speed with sound where available. Use `npm run review -- "<export.mp4>"` on studio projects, examine the evidence and verify fixes on the new export. Report the scope of viewing and any gaps precisely. Never imply continuous viewing from sampled frames.

## Make the film

1. **Develop or ingest.** Follow [Direction and continuity](references/direction.md) for ideas, adaptations, genres and long-form work. Turn beats into shots with stable IDs, visible actions, time budgets and cut motivations. Preserve supplied dialogue and canon unless asked to adapt them. Skip already completed stages.
2. **Prove the look.** Choose a demanding moment. Build one reusable performer or focal object, its set and the camera. Use [Animation and cinematography](references/animation.md) for procedural modeling, motion, optional rigs and effects. Block silhouettes and eyelines before fine surface work. If the user wants boards only, deliver the requested boards and stop there.
3. **Set up editable source.** For an existing project, preserve its stack and conventions. For a new film, resolve this skill's directory from the loaded SKILL.md and run `node "<skill-dir>/scripts/create.mjs" "<new-project>"`. In the new folder run `npm ci --ignore-scripts`. [Studio commands](references/studio.md) covers dependencies, the timeline contract, preview and rendering. The runnable ten-second film is an example. For a new story, replace its cast, stages, shot data, speech, captions and ambience. Remove unused sample assets from the new project. Do not reskin the example as every film.
4. **Time the performance.** Use [Voices and sound](references/sound.md) for casting, dialogue, visemes, cues, effects and score. Lock actual line readings before polishing the face. Anchor speech and effects to shots. Keep voice identity and room perspective consistent. Respect silence.
5. **Screen a rough cut.** Run `npm run check`, `npm run boards` and `npm run render -- --width 960` as appropriate. Review the export with `--width 960`. At each requested checkpoint present a concrete artifact, describe the open decision and wait for that decision. In autonomous mode, fix issues and proceed.
6. **Finish or revise.** Render per shot or sequence, reassemble and repeat the detail review on the final file. For in-scope fixes, correct the source, rerender affected shots and check each repair plus the adjoining cuts. Use [Studio commands](references/studio.md) for caching, verification and recovery. Save review status at sequence boundaries. Distinguish a pilot, a work in progress and a completed film.

## Delivery

Give the user direct paths to the requested outputs and editable project. Include the shortest useful replay or revision command. State any material defaults, missing audio, unverified details and unfinished sequences. Keep temporary captures, private voice data and caches out of portable deliveries. For another episode, retain the cast and world records and start a separate edit.
