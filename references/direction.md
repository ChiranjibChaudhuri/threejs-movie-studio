# Direction and continuity

For deep craft guides on dramatic structure, dialogue subtext, action beats and camera coverage, see [Screenwriting and dialogue](screenwriting.md) and [Choreography and coverage](choreography.md).

## Enter at the supplied level

| Starting material | First useful artifact |
| --- | --- |
| One sentence or mood | A premise with a specific obstacle, an observable choice and a final image. Offer alternatives only if the user wants to choose. |
| Book or long prose | A source map by chapter or page, point of view, must-keep lines, adaptation choices and a runtime budget per sequence. Track condensed or combined events. |
| Screenplay | Scene IDs, locations, cast, dialogue, time of day, prop changes, actions and cut points. Check read time against requested runtime. |
| Boards, shot list or supplied assets | Preserve IDs, framing and intended order. Inspect actual scale, orientation, rig, clips, textures, usage rights and missing dependencies before building. |
| Existing episode or scene | Read the last approved state and compare the requested change against adjacent shots. Update only affected records and dependencies. |

For an adaptation, translate interior thought into observable behavior when possible. Keep the story's distinctive details. Check provenance and the host's constraints on material, characters and likenesses. Use original designs when the brief gives only a style reference.

## Turn beats into shots

For each scene identify who wants what, the change the camera must show, and the exit state. Mark physical beats before dialogue. Build an animatic when pacing, scale or cost is uncertain. Use integral frame ranges and give extra frames to comprehension, gesture completion and the listener's reaction. Enter late and leave once the beat lands.

Example at 24 fps from the starter film

| Shot | Frames | Picture and change | Cut or sound |
| --- | --- | --- | --- |
| S01-010 | 0–71 | Approach through grass. Pip looks up and offers a hand. | Cut as the visitor settles. |
| S01-020 | 72–155 | Close view. A surprised mouth shape, a pause and a shift of gaze past the visitor. | Speak “Oh. You brought friends.” The first answering points appear. |
| S01-030 | 156–239 | The camera retreats as the hand lowers and the valley answers. | Let the wings and light finish the thought. |

Record the target of each eyeline, camera side, lens, screen direction, light direction and entry/exit pose. For shot review provide IDs and timecodes alongside stills. Mark provisional temp material explicitly. When a user approves a stage record the scope of that approval. For standalone scripts, run `npm run script:init -- screenplay.json` to scaffold `out/scripted-film.json`, `out/screenplay.fountain`, `out/sound-spot.json` and `out/dialogue-sheet.json` with overflow, overlap and 180-degree axis diagnostics.

## Route by film

- **Character and family stories** — choose a readable desire, physical business, an obstacle and a reaction. Distinguish voices by cadence and intention. Preview the silent performance first.
- **Anime or graphic style** — define silhouette, palette, shading bands, outline width, facial library and hold cadence. Animate selected poses on twos at 24 fps while retaining smoother camera movement where appropriate. Keep perspective and volume coherent.
- **Adventure, trailer or cinematic realism** — motivate scale through parallax, atmospheric depth and a known-size subject. Vary shot duration and lens for the reveal. Put detail where the camera gets close. Test against a representative final frame before promising realism.
- **Historical or documentary** — separate sourced reconstruction from artistic inference in the project notes. Check period materials, geography, labels and spoken claims. Make conjectural scenes legible as reconstructions.
- **Educational, scientific or disaster visualization** — record sources, units, coordinate system, time compression, missing data and uncertainty. Distinguish an illustrative effect from a computed field. For a map, project coordinates to local metric axes before building geometry. Use a fixed legend and test known locations and times. For a stochastic sequence, store the input realization and seed. Verify quantitative claims independently. Use clearly labeled synthetic data if appropriate.

## Maintain a production record

For multi-scene films or recurring episodes, keep concise, editable project records near the source. Use existing formats when available. At a minimum make these decisions recoverable.

- **Brief** — language, audience, visual grammar, sound treatment, frame rate, runtime, delivery, decisions delegated and remaining reviews.
- **Cast** — stable ID, versioned factory or rig path, height, proportions, palette, costume variants, dominant hand, signature movement, facial controls, voice reference and pronunciation. Save a neutral turnaround and expression stills from the actual rig.
- **Locations** — metric axes, floor height, landmarks, set dimensions, camera side, reusable dressing, palette, time, atmosphere and lighting presets.
- **Continuity** — per-shot incoming and outgoing state, including props and their hand, gaze, emotion, visible damage, knowledge and weather. Tie deliberate changes to story events. Keep episode-specific changes out of the base model.
- **Progress** — source version, canonical asset versions, completed frames, review state, remaining tasks and exact next command. Pin delivered episodes before changing shared assets.

For a long film validate a dialogue scene, a wide shot and the toughest effect early. Split into coherent sequences. Screen each in context, then join and check the complete cut. For a time or hardware limit, preserve completed outputs, a resume point and an honest account of what remains. Never substitute a trailer for a requested full movie.
