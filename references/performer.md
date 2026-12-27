# Full-body performance from an image

Use a supplied, well-rigged model when available. To build an original upright animal character or prop from a front cutout, this project includes a local reconstruction tool and an editable 3.5-second shot. Fern is a red panda railway courier. She tracks a brass signal bell, catches it after a bounce, then looks to the owner. The animated scene is silent.

## Run the example

```sh
node "<skill-dir>/scripts/create.mjs" "Fern Express" --performer
cd "Fern Express"
npm ci --ignore-scripts
npm test
npm run check
npm run boards -- --width 960
npm run preview
```

The starter includes the original transparent front and rear concepts, fitted skinned GLB, physics samples and shot. Preview, boards, tests and WebGL rendering work without model weights or a reconstruction dependency. Inspect the six chosen frames alongside the concept in `out/boards-film-960x540/Catch-study.jpg`. Study the eye direction before the head turns, the ball's closest point to the floor, the paw contact and the expression as the character looks back up. Compare both shoulders throughout the turn.

Open **Rig review** in preview. Orbit a paused frame, compare the paw and face views and toggle the skeleton. For the longer moving handoff and a simulated sorting machine, follow [Physics and motion](physics.md).

## Make a new model

1. Choose a single full-length front panel. Keep the source sheet, profiles and acting poses for comparisons. Supply a transparent PNG cutout with the entire subject and no cast shadow. For an upright biped, separate limbs from the body, spread the feet slightly, point the muzzle forward and angle both arms down and out. Keep props, tails and loose clothing clear of the torso. For extreme proportions, start with a purpose-built rig.
2. Set the subject's real height in metres. Work in a fresh file. Keep an unprojected reconstruction for turntable checks.
3. Inspect front, back, both profiles, bent elbows and the lowest squat before animation. Test whether parts fused, disappeared or formed a projection at the rear. Compare projected details with the neutral view at the intended lens. Check the back with flat light. Fix geometry before adjusting texture or lighting.

```sh
npm --prefix forge ci --ignore-scripts
node --test forge/forge.test.mjs
node forge/build.mjs --image reference/actor.png --height 1.65 --resolution 144 --rig --output out/base.glb
node forge/build.mjs --image reference/actor.png --height 1.65 --resolution 144 --project --rig --output media/actor.glb
node forge/build.mjs --image reference/actor.png --back reference/rear.png --height 1.65 --resolution 144 --rig --output media/turnaround.glb
node forge/build.mjs --image reference/parcel.png --height 0.28 --output media/parcel.glb
```

The first build downloads a pinned quantized encoder of about 436 MB and a small decoder. The optional `--full` encoder is larger. Files are verified against SHA-256 digests and cached under `forge/models/`. The encoder and decoder run on the CPU through ONNX Runtime. The browser handles NVIDIA rendering. The tool keeps input images local and caches image-specific features. Keep this folder private and outside project archives. Use `--offline` with cached models, `--resolution` from 48 to 256 and `--force` only to replace a chosen GLB. Sampling work grows cubically.

The builder checks each new file with the [Khronos glTF Validator](https://github.com/KhronosGroup/glTF-Validator) before writing it. Errors stop export. Review warnings and run `node forge/validate.mjs media/actor.glb` after later edits. Validation checks file structure and data. It cannot judge resemblance, weight distribution or motion.

The reconstruction predicts unseen surfaces. A single view cannot recover exact rear markings, fingers, teeth or topology. The default mesh uses neural vertex colors. Optional `--project` aligns front bounds and tests triangle visibility with a depth buffer. It can stretch detail near the silhouette and at occlusions. For a rear view, use `--back` with an isolated transparent rear PNG in the same stance, scale and lighting. Match shoulder, cuff, heel and collar heights first. The studio mirrors the projection axis and tests visibility from behind, packing both views into one atlas. Geometry is still inferred from the front. Check side seams and the tops of shoulders. Prefer authored UVs and textures for a hero turn. Optional `--rig` keeps the largest connected component and estimates a 21-joint skeleton with up to four weights per vertex. Check for missing detached parts. The estimator assumes standing humanoid proportions. Choose a separate quadruped, wing or tentacle rig for other anatomy.

Load the GLB with GLTFLoader in a new stage. Set the shot's stage and study reference accordingly. The GLB stores a rest pose. Individual motion, facial shapes, hair, tail, costume fit and blocking belong to the actor in the stage code. For a different performer, remeasure those landmarks, build its own expression targets and adapt contact points before reusing the shot. Use the [human portrait workflow](character-studio.md) for expression panels and speech on the fitted human head. Fern has moving eyelids, a hinged jaw expression, an oral cavity and a tongue. Speech still needs timed phoneme shapes.

## Reproduce or adjust Fern

```sh
node forge/build.mjs --fern --output out/rebuilt.glb
node forge/physics.mjs
npm run check
```

The two cutouts were created with built-in image generation. The briefs are in `reference/Fern-prompt.txt` and `reference/Fern-rear-prompt.txt`. The sample uses digest-checked images, a 192³ field, a manually bounded back volume and a calibrated front projection in `reference/Fern-fit.json`. This fit is specific to the sample. Inspect `forge/mesh.mjs` for joint placement and binding. The world uses +Y up and +Z forward. L is the actor's left.

- **Contact and weight.** `forge/physics.mjs` replaces the baked `src/shared/flight.json`. Rapier advances a 120 g sphere of radius 83 mm at 240 Hz with gravity, friction, spin, restitution and continuous collision detection. The loop and decoration are visual details. The deliberate transition to a paw constraint occurs at 1.055 s. For new action, adjust the launch, solver and handoff together. Inspect velocity as well as position at the catch. This is a rigid prop with authored character animation.
- **Acting.** `src/shared/fern.js` solves two-link legs and arms in world space. Use `src/shared/kinematics.js` on rigid unit-scale chains. Place the bend direction away from the target axis. The ear and tail tracks use fixed-rate damped springs so retakes can seek freely. `src/shared/coat.js` creates local facial targets, tapered skinned guard hairs and a curved brush. Test a full blink, a moment of recognition and the opposing head and eye turns. For new facial anatomy, fit eyeballs, lids, muzzle and jaw to real landmarks.
- **Checks.** `checks/express.mjs` poses the loaded skeleton, tests one floor impact and rejects contact, grip, reach or ankle error of 1 mm or more. The mesh probe separately tracks deformed sole and palm vertices, sleeve edge stretch and local joint speed. Inspect the frames with the highest readings. These sampled regions cannot rule out self-intersections elsewhere. Step through frames 12–15 and 24–32 at native size. Review the silhouette and contact shadow as the camera pushes in.

## Native UHD and path tracing

```sh
npm run gpu
npm run render -- --gpu nvidia --encoder nvenc
npm run review -- out/film-3840x2160.mp4
npm --prefix trace ci --ignore-scripts
npm run trace -- --gpu nvidia --shot Catch --frame 76 --width 960 --samples 12 --tiles 2
npm run trace -- --gpu nvidia --shot Catch --frame 76 --width 3840 --samples 48 --tiles 2 --bounces 3 --denoise --sharp
```

Use a supported GPU policy and encoder on other hardware. The MP4 uses WebGL with a moving focus plane and shutter integration. Use the separate WebGPU trace command for a still, or add `--count N` for N consecutive poses. The trace camera samples a physical aperture with a focus distance based on Fern's head. It freezes motion within each traced frame. Check noise, glints and temporal flicker before committing a whole sequence. Never describe a WebGL movie as path traced based on a single proof.

A 2×2 grid at UHD renders four 1920×1080 camera subfrusta. The tracer reuses one acceleration structure for those tiles and rebuilds it for the next pose. Each tile must reach the requested minimum before capture. FFmpeg joins native pixels, then applies requested filtering and luma sharpening. Inspect the raw image, both centre seams, eyes, glints, edge hairs and a filtered crop. Sharpening can amplify noise. More samples improve convergence. Check GPU vendor, dimensions, minimum samples and elapsed time in the trace report.

## Reuse decisions

- [TripoSR](https://github.com/VAST-AI-Research/TripoSR) and the [ONNX export](https://huggingface.co/fernandotonon/QtMeshEditor-triposr-onnx) supply the single-image model. The JS tools use ONNX Runtime, Surface Nets from isosurface, pngjs and [glTF Transform](https://gltf-transform.dev/) for the GLB. Model weights are downloaded separately.
- [Rapier](https://rapier.rs/docs/user_guides/javascript/getting_started_js/) handles prop dynamics. Baking once keeps its WebAssembly runtime out of playback. [three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer) supplies the optional WebGPU renderer.
- [Three.js Skills](https://github.com/emiliodominguez/threejs-skills) is useful for model inspection and optimization. [Cinematic Scenes](https://github.com/michaelheina/threejs-cinematic-skill-for-agents) is a reference for environment matching. These were reviewed separately and are not required or installed by the starter.
- For difficult binding, evaluate [auto-rig-web](https://github.com/n1khy/auto-rig-web) against the same flexion and foot tests. For persistent path noise, compare [Open Image Denoise](https://github.com/RenderKit/oidn) with the preserved raw sequence. Neither tool is included. The built-in filter uses FFmpeg.
