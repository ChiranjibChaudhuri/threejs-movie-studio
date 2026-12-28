# Code-first animation and cinematography

For full-body action, imported GLB contacts and density controls, follow [Human movement and character geometry](human-motion.md). Check contact and weight transfer in the actual posed rig before refining arm, head and cloth timing.

## Choose the representation

Choose a representation that holds up in the closest shot. For people, use [Faces, references and light](performance.md) to test a deforming rig early. Parametric geometry, nested pivots and instancing work well for props, stylized characters and sets. Keep the existing Three.js renderer unless a demonstrated shot requirement calls for another tool.

| Need | Approach | Check |
| --- | --- | --- |
| Stylized performer | Reusable JS factory with named joints, face controls and pose function | Silhouette and emotional expression at final shot distance |
| Detailed organic or human performance | Authorized rigged GLB, skeletal clips and morphs, or a carefully modeled procedural rig | Joint limits, weight transfer, hand interaction and close-up quality |
| Natural set | Seeded scatter by slope and density, layered terrain, repeated instanced meshes, a few art-directed foreground assets | Floating plants, repetitive scale, horizon tangencies, draw calls |
| Smoke, sparks, weather or trails | Spawn from seed and index. Compute age, velocity, drag and opacity from the frame. Use sprites for small particles and actual depth for hero volumes. | Discontinuities on seek, fill rate, transparent sorting |
| Collision, cloth or fluid | Use an appropriate lightweight solver only if needed. Bake fixed-step results keyed by seed and input versions. | Contact, plausible mass and repeatable random access |
| Camera or editing system already present | Keep GSAP, Theatre.js, Remotion or React Three Fiber when useful. Seek the timeline explicitly for each rendered frame. | Paused clocks, no second render loop, fonts and assets ready |

Use true scene depth and modeled motion. References guide color, forms, materials and staging. Do not treat a single flat illustration as a complete moving 3D performance.

## Build the character once

Use one world unit per meter unless the domain specifies otherwise. Keep a stable ground plane, rest pose and forward direction, and document any import transform. In a joint chain put the pivot at the articulation, then offset the mesh beneath it. Avoid nonuniform scaling on a parent with rotating children. Preserve a consistent rig interface across costumes.

Block a thought, anticipation, action, overshoot and recovery where appropriate. Offset eyes, head, chest, pelvis and trailing cloth in the order motivated by the action. Let the eyes find a target, land on it and hold. Offset blink timing from head onset. Carry breathing through holds without a uniform bob. Use purposeful asymmetry. For a walk, plant heel and toe in world space through stance, move the center of mass over the supporting foot, pass the free leg and counter-rotate shoulders. Test a contact pose in profile and from the shot camera. Avoid bending a joint beyond the rig's range. Use constraints or two-bone IK for sustained hand and foot contact.

The starter separates a performer (`src/shared/pip.js`), set (`valley.js`), sampling (`motion.js`) and direction (`src/stages/meadow.js`). Use `pose` with strictly increasing times and equally sized value rows when easing to rest at each key. For richer motion use the shared core modules:

- **`motion.js`** — `curve(keys, t, { mode: 'catmull'|'bezier'|'linear'|'smooth'|'step'|'twos' })` for continuous splines, cubic-bezier eases and anime on-twos holds; `slerpPose` for shortest-arc quaternion keys; `noise1D`/`fbm1D` for deterministic drift.
- **`camera.js`** — `focalToFov(mm, aspect)`, `SHOT_SIZES`, `frameShot()`, `coveragePair()` (same-side 180-degree master/reverse framing), `dollyZoomFocal()`, `cameraProject()`, and `cameraRig(camera, config)` with splines, target tracking, auto-focus, handheld drift and sub-frame-safe impact `impulses`.
- **`choreography.js`** — `blockingTrack()` (with `plantedMotion`-compatible `footContacts()`), 5-phase `actionSequence()` with `hitstop` and `reactionTrack()`, ensemble `formation()`, `checkLineOfAction()` and `checkBlocking()`. See [Choreography & coverage](choreography.md).
- **`dialogue.js`** — `estimateSpeechDuration()`, previs `textToVisemes()`, `dialogueToCaptions()` and `dialogueScene()`. See [Screenwriting & dialogue](screenwriting.md).
- **`performance.js`** — includes `determination`, `skepticism` and `awe` alongside core dramatic expressions.
- **`kinematics.js`** — `twoBone`, `springTrack`, `springTrack3D`, `lookChain` (reset-deterministic multi-joint aim) and `footLock` (ground-clamped stance lock).
- **`clips.js`** — `clipSequencer(actor, animations, schedule)` for seek-deterministic GLB clip blending, loops (`repeat`/`once`/`pingpong`) and crossfades.
- **`cloth.js`** — `bakeCloth({ geometry, pinned, colliders, wind, seconds })` for fixed-step Verlet cloth/strands compatible with WebGL, WebGPU and Cycles (`mesh.userData.deforming = true`).
- **`particles.js`** — `particleField({ preset: 'rain'|'snow'|'sparks'|'dust'|'petals'|'smoke', count, seed })` for seek-deterministic instanced weather/VFX (`userData.animated = true`).
- **`look.js`** — `trackShadow(light, target, { size, distance })` for texel-snapped moving directional shadows.
- **`csm.js`** — `cascadeShadows({ scene, camera, cascades, maxFar, mapSize })` wrapping Three.js's built-in multi-cascade shadow maps.
- **`world.js`** — `heightField({ width, depth, heightFn, colorFn })` and deterministic slope/height-filtered `scatterOnTerrain()`.

## Optional GLB performance

Use the Three.js add-ons already available in the starter. This fragment assumes `T` is Three.js and the local GLB contains a clip called `Reach`.

```js
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';

const source = await new GLTFLoader().loadAsync('/media/performer.glb');
const actor = clone(source.scene);
scene.add(actor);
const mixer = new T.AnimationMixer(actor);
const clip = T.AnimationClip.findByName(source.animations, 'Reach');
if (!clip) throw Error('Missing Reach clip');
const action = mixer.clipAction(clip);
action.setLoop(T.LoopOnce, 1);
action.clampWhenFinished = true;
action.play();
function seekReach(t) {
  action.reset().play();
  mixer.setTime(T.MathUtils.clamp(t, 0, clip.duration));
}
```

Use a separate mixer per actor. Inspect clip names and root motion to avoid double translation. For a blend set action weights and local times from the frame, then apply facial and gaze overrides after mixer evaluation. Verify a backward seek after a clip has ended. Clone materials before individual costume edits. Release shared GPU resources only after the last instance is done.

## Direct the shot

- Assign a focal subject, a foreground cue, a middle action and a distant layer. Check the subject against the lightest and darkest areas. Use motivated camera movement, headroom and looking room. Control the horizon and avoid an object growing out of a head.
- A useful lens conversion for a 36 mm wide virtual gate is `verticalFov = 2 * atan(36 / (2 * aspect * focalLengthMm)) * 180 / PI`. A dolly changes perspective. A zoom changes field of view. Set near/far tightly enough to protect depth precision. Update the projection matrix after lens or aspect changes.
- Maintain the action axis and direction of travel across cuts. Motivate a crossing with a visible move or a neutral angle. Match the same arc and speed on both sides of a cut. Keep the camera steady when the acting supplies the change.
- Decide the light source and mood. Balance key, negative fill or bounce, rim separation and contact shadows. Keep color textures in sRGB, data maps linear. For raw output shaders handle tone mapping and output conversion once. Preserve highlight detail and legible dark materials. Preview with and without effects before adding bloom or depth of field.
- Budget shadows, screen-space effects, geometry and texture size for the actual laptop. Prefer instancing, shared materials, lower draft resolution and cached shots. Re-evaluate outlines, particles and aliasing at the delivery resolution. Verify the first, middle and final frame in a different seek order before a long render.
