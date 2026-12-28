# Faces, references and light

## Establish a specific target

For human acting, prove the most revealing angle and the transition into it. Use an original or authorized, clothed rig with real eye sockets, lips, a mouth interior and enough topology for the shot. A sphere head and floating features can suit a graphic character. For realism, preserve skin continuity around sockets, nose, cheeks and jaw. Budget detail by screen size. A background performer can use a simpler rig.

Use an existing design when available. For a new design or a look the team still needs to define, use available image generation to make a guide. If a 3D model already exists, render neutral front and three-quarter views first and supply them as identity references. Keep the selected sheet, its prompt, provenance and key decisions in the project's `reference/` folder. Resolve differences across views by choosing one canonical face. Keep personal or restricted source images out of distributable projects.

**Example prompt for a reference sheet**

> Six equal panels in two rows of three, same original adult performer, same proportions, hairline, costume, scale and portrait lens throughout. Top row shows front, three-quarter and profile in diffuse neutral light. Bottom row shows the exact beats of the shot under its motivated lighting. First the character studies the ground, brows drawn together. Then the eyes find someone off camera right, jaw just parted. Finally the cheeks rise into a small, uneven smile. Preserve the jawline and distance between eyes. Show the light source in the eyes. No captions.

Substitute the actual story, facial landmarks, pose, style, palette, surfaces and shot lighting. For sets, use a separate design view to judge depth layers, scale and light. For materials, request clean, evenly lit, tileable surface samples when useful. A shaded portrait is unsuitable as skin albedo. Use UV-matched textures, model depth and rigged movement. Keep the reference out of the movie. If image generation is unavailable, direct from supplied art or a neutral 3D proof and disclose a missing requested sheet.

Translate the sheet into decisions. Compare brow-to-eye spacing, eye width, nose projection, jaw contour, hair and costume silhouette in neutral views. In the acting row compare pupil position, visible sclera, lid compression, cheek volume, lip corners and jaw angle, then key direction, color separation and highlight width. Change one cause at a time and rerender with the same lens. For an off-center shot inspect uncropped frames too.

## Work from a character sheet and a concept frame

Use the sheet to define the recurring actor. Use the concept image to define a particular composition, palette, set and light direction. For a new film, generate the sheet first when needed. Use the approved sheet as the image reference when generating that character in the scene concept. Record which views and panels define their identity. Keep both source files in the private reference folder.

For a full-body character generated from an isolated front view, use the [performer starter](performer.md). Compare the silhouette from each view and inspect the back before relying on the result. Use a separate shot concept to judge lighting and mood.

1. For casting, start with [Character Studio](character-studio.md) for the included human mesh. Fit the neutral front view and import named acting panels, keeping the profile for inspection. For a different actor, match a rigged model to the approved front, profile and three-quarter views. Render the model in comparable poses. Compare proportions, hairline, costume and expression extremes before adjusting light. A sheet alone does not supply mesh topology, skin weights or speech shapes. The example uses a separately authored CC0 GLB.
2. For staging, block the concept's horizon, occlusion, distance, light and lens in 3D. Enter the frame's filename as the shot's `study.reference`. Use the guide's full-image coordinates for measured zones. Each study takes one image. If actor poses and scene lighting need separate comparisons, run a board pass per image, changing the zones for each. Prior snapshots stay in `out/history/`.
3. In the bundled example, `reference/Rowan.png` combines both roles. Its upper row shows turnaround views and the lower row shows acting and lighting concepts. Inspect `reference/Rowan-prompt.txt` for the prompt and source direction. The measured portrait lighting search optimizes marked regions. The saved fit and expression library come from the front and acting panels. The agent directs the staging, timings, eye targets and overrides, then judges the finished motion visually.

## Choose a starting point

- **Working portrait.** Run `node "<skill-dir>/scripts/create.mjs" "Look test" --portrait`, then `npm ci --ignore-scripts`, `npm test`, `npm run check` and `npm run boards -- --width 1280` in the new folder. Compare `out/boards-film-1280x720/Doorway-study.jpg` with the uncropped PNGs. For motion use `npm run render -- --width 960`. See [studio commands](studio.md) for review and full resolution.
- **Another actor.** All six starter variants have `src/shared/performance.js`, `gaze.js`, `look.js`, `motion.js` and `visemes.js`. On an existing film copy only missing helpers, merge local changes and use the project's own stage. Keep approved scenes and audio intact. For a custom stylized rig drive its joints or curves with the sampled values.
- **Rowan-specific details.** In the portrait example, edit `shots[].performance` in `film.json`. The separate `body` rows are continuous seconds, head pitch, yaw, roll and chest pitch in radians. A beat with a `pose` reads the fitted channels in `src/shared/character.json`. The camera and lights are in `src/stages/portrait.js`. `src/shared/rowan.js` fits eyes, brows, teeth, hair, collar and shading to this one CC0 model. Those coordinates, morph transfers and jaw partitions depend on the exact mesh. Use the new actor's own proportions and hierarchy when recasting. The stock example demonstrates a close-up, with no authored walk, speaking take or full-body routine.

## Bind and direct

See [Studio 2 controls](studio-2.md) for coupled facial actions, breathing, expression-driven skin folds, and the portrait preflight. Run `face.validateSpeech(sample.speechKeys)` immediately after compiling a speaking track. The binder also checks these shapes before assigning the first weight. Missing or empty named vowel and consonant shapes need aliases or a suitable component rig.

Load the actor as in [Animation](animation.md). Inspect `inspectFace(actor)` once during development. It lists materials, maps, morph names and shapes without position changes per mesh. Some channels may live on bones or other meshes. Check both sides in isolation and together. Correct mislabeled, inverted, empty or missing controls. A dictionary match alone cannot prove a blink closes. Keep an actor-specific mapping beside the cast data.

```js
import { bindFace, faceTrack, inspectFace } from '../shared/performance.js';

// After loading, before posing
console.log(inspectFace(actor));
const face = bindFace(actor, {
  aliases: { eyeBlinkLeft: 'CloseL', eyeBlinkRight: 'CloseR' },
  required: ['eyeBlinkLeft', 'eyeBlinkRight', 'mouthSmileLeft', 'mouthSmileRight'],
});
const sample = faceTrack({
  beats: [
    { at: 0, mood: 'concern', amount: .68 },
    { at: .8, mood: 'concern', amount: .74 },
    { at: 1.12, mood: 'surprise', amount: .5 },
    { at: 1.5, mood: 'surprise', amount: .4 },
    { at: 2.35, mood: 'relief', set: { mouthSmileRight: .37 } },
  ],
  gaze: [[0,-.3,-.2],[.72,-.3,-.2],[.82,.35,.1],[2.4,.35,.1]],
  blinks: [.48, 1.79],
  mouthLag: .06,
});

// In draw, after the body and head have been set for this frame
const performance = sample(time);
face.apply(performance);
```

Use continuous seconds from `time` for action across cuts. Keep shot offsets and performance keys consistent. With multiple shots compile the track once per performance. Sample from absolute time even when previewing backward. The portrait stage reads these keys. Other stages must call the helpers explicitly.

- Named starting poses are `neutral`, `concern`, `surprise`, `relief`, `joy`, `sadness`, `anger`, `fear` and `disgust`. Each beat is a complete pose. Scale it with `amount` from 0 to 1, then override individual normalized channels with `set`. Hold by repeating a pose at a later time. Use a small delay for the mouth if the eyes register a thought first. Vary duration, posture and asymmetry by character.
- Bindings accept standard ARKit-style names, common side suffixes and explicit aliases. A key drives all matching pieces, including separate lashes and teeth. Use `include: mesh => ...` to isolate the actor or face. Use `channels` for a smaller owned set. Aliases add owned keys. Every owned value resets each sample, so exclude identity shapes and any channels controlled by a clip. Check `face.matched` and require story-critical controls. Drive unrelated expressions with custom `set` keys and mappings.
- Gaze rows are time, horizontal and vertical in the range −1 to 1. Positive X goes toward the actor's left for a +Z-facing actor. Positive Y goes up. The track drives look morphs and outputs the signed pair separately. For eye bones, call `const look = aimEyes([left, right])` from `gaze.js` at rest, then `look(worldTarget)` after head motion. Use independent pivots with local +Z forward and +Y up, or add corrective parents. The result reports clamped angles. When the target is unreachable, turn the neck and torso. Avoid applying both eye-bone and eyeball morph rotations. Use lid-only shapes to follow vertical aim.
- Give an offscreen partner a stable world point. Move the eyes in a short motivated shift and hold. Let head, neck and chest follow at different rates. Check the in-between frames for a rolled eye. Blink times mark closure peaks in seconds. Test upper and lower lid contact over a round eye, lash attachment and a readable reopen. Keep a key reveal visible. Check for repeated mechanical breathing and an endless idle smile.

## Speech and expression

Use the actual dry take and [timed mouth cues](sound.md). Supply `speech: {start: 1.2, cues: mouthCues, mode: 'named'}` to `faceTrack` alongside beats. The start is in performance seconds, each ordered non-overlapping cue is relative to the recording, and the blend duration `fade` defaults to 0.045 seconds. The sample is silent. Adding mouth keys alone produces no audio.

For `named`, verify the used A–H cues have the corresponding `viseme_PP`, `viseme_SS`, `viseme_E`, `viseme_aa`, `viseme_O`, `viseme_U`, `viseme_FF`, `viseme_nn` shapes, or alias them. Use `components` for approximate jaw, press, stretch, roll and pucker on an ARKit-style rig. Calibrate the map to each actor and language. X releases control to the expression. The pass attenuates competing lip poses, protects a closure and avoids doubling the jaw. Check that upper teeth stay fixed, the lower arch and tongue follow the jaw, and a smiling M/B/P still seals. Keep eyes alive through pauses. Inspect muted and with the line.

## Light and surface

Establish world scale and a neutral light test first. Use a motivated broad source with negative fill or bounce, a rim only where motivated, and a light that makes a small, stable corneal reflection. In the portrait, area lights model soft sources. The directional light supplies shadows. Match direction and soften the transition at real scale. Check brows, nose, lips, collar and shadow contacts at delivery resolution.

- Keep authored materials where they already work. `surface(source, role, overrides)` in `look.js` creates a physical variant for `skin`, `cloth`, `hair` or `cornea`, preserving maps. It shares textures. Avoid changing maps across instances unintentionally. `const free = await environment(renderer, scene, {intensity:.3})` supplies filtered room reflections. Pass `url:'/media/interior.hdr'` for an authorized local equirectangular HDR. Call `free()` on disposal. Release the last user's skeleton, textures and geometry too.
- For a separate LDR texture on glTF use `prepareMap(texture, 'normalMap', {renderer})` or the corresponding material slot. It sets flipY false, capped anisotropy and sRGB for color, with no color transform on data. Verify UV channel, scale, orientation and roughness/metalness packing. Embedded maps already carry loader settings. Use exactly one display transform.
- Keep skin dielectric, tune roughness by region and use subtle, stationary pore normals. Add folds driven by the expression when visible. Distinguish moist lips, tear film, iris depth, sclera and hair breakup. Match cloth weave to real dimensions. Watch for comb-like hair, clipped alpha, UV seams and shimmer. A procedural bump or bright rim does not simulate subsurface scattering.
- Reach for GLSL when a specific measured surface or effect still fails, such as masked wrinkle normals or thin-ear backlighting. Keep morphing, skinning, shadows, color conversion and seek determinism intact. Test the same motion with the shader off and on. For photographic hero shots consider a higher-detail sculpt, expression correctives, groom, displacement and an offline renderer if needed. Preserve the user's chosen pipeline. Test one representative frame and its neighbors before committing to a costly change.

## Accept the shot

Use [the detail review](detail-review.md) and a comparison sheet at the neutral, reveal and settle poses. Add blink, contact or consonant frames where useful. Check cheeks and brows as well as lips, the target through the entire head turn and the identity at the cut. Review the actual encoded movement. Record what still differs from the reference, especially when a realistic treatment remains visibly CG.
