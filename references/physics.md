# Physics and motion

Start with an original action that involves a planted contact, a change of support and a consequence the audience can follow. In *The Last Dispatch*, Fern catches a bell, steps, pivots and releases it into a chute. The bell swings a hinged paddle, seven numbered markers topple, packages spill and Fern reacts. The silent film runs for 226 frames at 24 fps. The cameras share a continuous pose and simulation.

## Rehearse the five shots

```sh
node "<skill-dir>/scripts/create.mjs" "The Last Dispatch" --dispatch
cd "The Last Dispatch"
npm ci --ignore-scripts
npm test
npm run check
npm run boards -- --width 960 --draft
npm run preview
```

Open **Rig review**. Drag to orbit and use arrow keys to step. Check the palm at the bounce and catch. Switch to Side or Back and toggle Skeleton for the pivot. Watch the left and right boots during their separate support intervals. Compare the release with the following shot, then jump to Paddle, Spill and Landing. Switch to Face for the reaction. The viewer shows the editable performance in inspection lighting. Review the final cut in the film player as well.

Use `npm run render -- --gpu nvidia --encoder nvenc` on a compatible NVIDIA machine. The default project resolution is 3840 × 2160. Run `npm run review -- out/film-3840x2160.mp4`. Use the [tracing workflow](rendering.md) to test a short section separately. Inspect fingertips, floor shadows, seam lines, fast edges, fur and catchlights at delivery size.

## Build a different event

1. Set world units in metres and time in seconds. Set a common shot offset. Author the feet, torso, hand and gaze in `src/shared/fern.js`. Solve joints from the rest pose at each sample. During a plant, target a fixed world point. Lift, move, turn and settle the other foot before shifting weight. Use a bend pole distinct from the target direction.
2. For a held object, match the deformed palm surface. In `src/shared/sorter.js` the release pose and the central difference of hand positions supply the dynamic sphere's initial transform and linear velocity. Spin is an art-directed initial condition. Use a separate free-flight track after release.
3. Use `simulate({seconds,hz,gravity}, build)` in `src/shared/physics.js`. The synchronous builder receives `{R,world,add}`. Register a unique name, rigid body descriptor and collider descriptor with `add`. Return a function of time for moving kinematic bodies if needed. Build simple colliders at the same dimensions and centres as the visible parts. Use continuous collision detection for fast bodies. Pick friction, mass and restitution for the materials. Set constraints before starting the simulation.
4. Import [Rapier](https://rapier.rs/docs/user_guides/javascript/rigid_bodies/) through the supplied module. A take runs at a fixed 240 Hz by default. The helper records contact starts, position and orientation, then releases the world. Sample movable bodies using `track.sample(name,seconds,mesh.position,mesh.quaternion)` under an untransformed parent. The helper interpolates at shutter samples and arbitrary seeks. Set the duration to cover the last exposure. Queries outside the interval clamp to the nearest endpoint.
5. Use `storyTime` to map film seconds to performance seconds. The example slows the impact to 44% speed. `filmTime` maps measured collisions back to the timeline. Solve in physical time and retime the camera and action together. Keep the same time mapping in preview, trace, quality checks and viewer.
6. Check `out/check-film-3840x2160.json`. The dispatch check validates release continuity, ten ordered contacts, package stability before impact, a floor hit, a spill and plant and reach errors. The reported speed error compares the release velocity with the first simulated interval, including gravity. Update the scenario checks to suit the new geometry. Review both sides of every cut for occlusion and framing.

## Experiment with an unrestrained bell

Create the [Fern Express](performer.md) project using `--performer`. Select **Free bounce** in Rig review, change gravity or restitution and inspect the new contact list. These changes are local to the viewer. For a film take, set the following property on the Catch shot in `film.json` and run the checks again.

```json
"physics": { "mode": "free", "gravity": 9.81, "bounce": 0.803, "speed": 1 }
```

Use gravity from 0.1 to 30 m/s², restitution from 0 to 1 and a launch speed multiplier from 0.25 to 2.5. Remove the property to restore the directed catch. Free mode uses a sphere and kinematic proxies for the palm, limbs, head, boots and torso. It allows a miss or a deflection. The actor follows the authored movement and watches the prop. Inspect the contacts before accepting the performance.

The directed catch uses a baked Rapier flight, a calibrated grip constraint and inverse kinematics. In Dispatch the chute, hinge, markers and parcels respond to the new rigid body simulation. The actor drives the action. The solver does not compute muscle response, individual finger pressure, cloth, fur collisions or a full ragdoll. Small decorative details such as the bell loop and parcel bindings are outside the colliders. Review close contact at the mesh level.
