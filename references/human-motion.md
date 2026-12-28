# Human movement and character geometry

## Start with a performance

Choose `--duel` for articulated action and contact, `--alpine` for gait on terrain, or `--portrait` for a speaking face. Use the source character and camera when revising an existing project. To try a complete original action scene, run these commands outside the skill folder.

```sh
node "<skill-dir>/scripts/create.mjs" "Fight study" --duel
cd "Fight study"
npm ci --ignore-scripts
npm test
npm run check
npm run preview
```

The duel contains 15 shots and an 18-second performance. It has a custom WebGL2 finishing pass, procedural scenery, two original bareheaded martial artists, an eclipse, ice, fire and debris. The template ships silent. Its original choreography uses 24 source frames per second. To render at twice the rate while preserving duration, double `fps`, each shot's `offset` and `frames`, and any frame-based cues. The stage samples intermediate poses at absolute source time.

## Choose the movement and geometry independently

Add this property to `film.json` at the top level or inside a shot. A shot overrides just the properties it specifies.

```json
"human": { "motion": "natural", "detail": "high" }
```

| Stage | What changes with `natural` | What changes with `high` |
| --- | --- | --- |
| `duel` | Retimed foot plants, swing clearance, weight shift, separate hip, spine and head timing, shoulder reach, elbow and knee bend planes, wrist alignment, cloth lag | Weighted muscle and cloth surfaces, denser hair, fabric, wraps and footwear |
| `spine` | Upper body trails the stride, head compensates for breathing, existing foot and trekking pole constraints stay active | More samples on fabric folds, curved clothing, straps, poles and rounded pack corners |
| `portrait` | Head, chest and roll follow continuous curves through non-stop keys. Face, blink and speech cues retain their timing | Two local head refinement passes preserve skin influences and morph deltas before recomputing expression normals |

Use `draft` while blocking and `standard` for the original mesh budget. Use `authored` to compare the original timing and solver. New duel, hiker and portrait projects enable both features. If the property is removed, the duel keeps its natural and high defaults. The hiker and portrait then revert to authored timing and standard density. The CLI `--draft` controls lens sampling separately. Increasing density preserves the rig design. It cannot replace a missing facial rig or add motion capture to a rigid asset.

Inspect the same silhouette at full delivery size before increasing density. The martial artists have about 148k body triangles each in high detail before adding the facial asset. The headless contact check excludes the separately loaded face and simulated accessories. `meshStats(root)` in `src/shared/human-detail.js` counts mesh triangles including instances. It excludes particles and sprites. Use `segments(detail, base, minimum)` on round surfaces and `smoothProfile(rows)` for strictly increasing height rings. Keep hard edges intact. Leave an imported skinned asset's topology alone unless its weights, UVs, normals and every morph are transferred together.

## Use captured motion

The duel sets `human.costume` to `martial` and `human.capture` to `media/boxing.bvh`. The parry also uses `human.pair`. Set both `capture` and `pair` to `false` to inspect the natural performance without captured tracks. See [Realistic performance](realism.md) for contact calibration, face fitting, hair and cloth physics, and skin diffusion. Select `armor` to recover the older stylized costume. Switching to `authored` also bypasses capture.

The sample uses the [CMU boxing take credited in the notices](../NOTICES.md). The actor's hand offsets and trunk movement influence selected guard, punch and recovery windows in `src/shared/boxing.js`. Fixed marks, footwork, the high kick, leap, reaction arcs and finishing strike remain directed. Match a new clip's movement, coordinate axes, joint names and time windows before substituting it. The supplied boxing adapter expects a Y-up, +Z-facing MotionBuilder-style source and those specific beats.

For another rig use `motionCapture(text, names)` or `await loadCapture(url, names)` from `src/shared/mocap.js`. Map canonical joint names to source names, sample in seconds with `capture.sample(t, ['Hips', 'LeftHand'])` and call `capture.dispose()` when changing scenes. The returned positions use the source units. Scale by the actor's limb lengths before IK. `anatomicalLimb` in `src/shared/anatomy.js` binds two segment frames and a hinge bone to a continuous surface. The profile uses distance from the socket, depth and width. Call its update function after solving both segments. Its flex morph approximates muscle contraction.

## Author a new move

1. Mark the decisive contact and recovery first. Specify which ankle bears the load and which foot is leaving the floor. Use two identical world-space keys for the planted interval. Allow the pelvis to move toward that foot before release. Match hand or foot contact to a physical socket on the other actor.
2. In `src/shared/performance-ice.js`, body keys contain source frame, pelvis X, pelvis Y, forward lean, chest yaw and gaze pitch. A wrist uses forward, vertical and lateral offsets relative to the chest. The two foot tracks are called `toe` and `heel` for lead and trailing foot. Each controls a whole boot. Positions are in metres and angles in radians. Each fighter faces local +X. Mirroring occurs once at the rig root.
3. For a custom stage, compile tracks once. Call them by absolute time in `draw`. `motionTrack` uses non-uniform cubic interpolation. `footTrack` inserts lift and pitch between different ground contacts. Pass `{ slide: true }` for a deliberate skid. Key explicit positive clearances for kicks or jumps. Keep the support and swing phases separate.
4. Solve for the pelvis within reach of active contacts, then the legs and arms. `fitPelvis` limits height. `solveLimb` returns the joint, end and residual. Inspect residuals when a target lies beyond the limb. Supply a consistent bend direction and keep the wrist path away from the shoulder center. Test the approach and recovery at half frames.
5. Run `npm run check` and read `out/check-*.json`. Duel reports the largest planted ankle displacement between samples, sole clearance below the floor, contact reach error, and fastest rotation between adjacent half frames. It checks the boot support shape on flat ground. Inspect the knee plates, fists, cloth, props and effects separately. Watch at speed and step through the critical poses. A clean numeric check alone cannot establish believable weight.

## Imported clips and rigged characters

A custom stage must opt into the helpers. Applying the film property alone has no effect on arbitrary loaded models. For a GLB with a contiguous hip, knee and ankle, instantiate a sequencer and wrap its absolute pose once. Use seconds and world-space positions. Choose the pole for the model's forward axis.

```js
import { Vector3 } from 'three';
import { clipSequencer } from './src/shared/clips.js';
import { plantedMotion } from './src/shared/planted-motion.js';

const clips = clipSequencer(actor, animations, schedule);
const performance = plantedMotion(t => clips.pose(t), [{
  hip, knee, ankle,
  pole: new Vector3(0, 0, 1),
  contacts: [{ start: 0.2, end: 0.49, blend: 0.05 }]
}]);

function direct({ time, shot }) {
  if (shot.human?.motion === 'natural') return performance.pose(time);
  performance.restore();
  clips.pose(time);
}
```

Build the base pose including root travel before correction. Each interval samples the animated ankle at touchdown. Supply `anchor` (world Vector3) and `rotation` (world Quaternion) to place it explicitly. Blends extend outside each interval. Leave space between contacts on the same leg. Add a second leg to the array for alternating steps. During a full plant check the returned `miss` in scene units. Adjust the root or stride if the leg cannot reach. Use uniform scale, call `restore()` before detaching and dispose of the sequencer. Use separate schedule entries to repeat the same clip with different offsets, speeds and weights.

For existing generated films, back up the project and compare a fresh starter to its source. Bring over the shared motion and detail modules, connect the stage's actor factory to `shot.human` and merge changes to `timeline.js`, `player.js` and the relevant preflight check. Preserve local assets and shot edits. Installing a skill does not rewrite earlier films.
