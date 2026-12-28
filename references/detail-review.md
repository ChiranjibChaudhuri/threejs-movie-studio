# Detail review for a Three.js movie

The director owns the check. Treat a distracting one-frame fault, a drifting eyelid, a prop held by the wrong end and a missing consequence as real findings. Protect intentional stylization. Resolve small issues at the cheapest stage where they are visible. Use these tests where relevant without adding user approval steps.

## Set the targets before polishing

Write a compact project record. Reuse the existing character, scene and shot records where possible.

- **World** — meters per unit, up, forward, floor and gravity, the camera reference height, expected relative sizes, mass or handling, and intentional departures. Use scene units and ratios if existing scale is unknown. Never silently infer meters from geometry.
- **Assets** — name physical meshes and sockets separately from glow, dust, rig helpers and shadows. Keep rest dimensions, material references and scale transforms. Identify the smallest mark that has to read in close-up.
- **Shot** — name the story change and the viewer’s target. Mark in and out states, contacts, fastest movement, greatest extension, closest camera position and important sounds by frame. Define which crop, exaggeration, magic, compression of time or silence is intentional.
- **Evidence** — choose a measurable expectation from the design, then check the actual pose. For instance, a marked tire point should be nearly still against a straight road through contact. State a tolerance in scene units or output pixels appropriate to the shot. A distance smaller than one pixel in a wide shot can break a close-up.

## Before committing to a long render

Render a short continuous pilot at delivery settings, including an adjacent cut. Use a neutral material turntable or a moving light, an unlit color view and a gray clay view if lighting hides the problem. Compare the hardest close-up, widest scale shot and fastest contact. Keep diagnostic helpers out of the final beauty pass.

### A. Scale, construction and contact

1. **Size comparison.** Place the cast, held object, doorway, vehicle, vegetation and a known-size reference on a common baseline in an orthographic lineup. Include a ruler in world units. Compare height ratios, head to body, hand to handle, eye to horizon, tire to curb and tree to building. Repeat in the final lens at actual depth. If a small character nearly fills a doorway, establish a miniature entrance or revise the sizes. Preserve measurements across imports and cuts.
2. **Clearance.** Sweep the full moving silhouette through the narrowest part of an opening. Include hair, antennae, packs, wheels and trailing fabric. Check the actual overlapping slice, side posts, floor and lintel. A bounding box can overlap while the meshes clear. Confirm with a side view, depth pass, triangle test or appropriate collision shapes. Substep thin or fast objects between displayed frames.
3. **Construction.** Rotate hero assets. Inspect undersides, open tube ends, caps, seams, pivot locations, bevel width, mirrored lettering, inverted normals, nonuniform parent scale, visible facets and coplanar flicker. Check a loaded joint in its most folded and extended poses. Test where the object would break or hinge.
4. **Attachments.** Name both ends of each functional connection. Verify that a leaf meets the branch by its stem, fingers wrap a handle, a cable enters its socket and a wheel remains on the axle. Measure world-space socket distance during the entire hold. At release preserve position, orientation and inherited velocity. Retest the precise frame where parenting changes.
5. **Ground and weight.** Inspect soles, tread, rocks, furniture and plants against the *local* surface, including slopes. Scrub heel strike, toe roll, suspension travel, contact shadow and load transfer. Look from ground level for hovering, penetration or a shadow painted over empty space. Deform a soft support only as much as its load warrants.

### B. Texture and lighting

6. **Material identity.** Compare rubber, enamel, glass, skin, bark, cloth, metal and water under the same moving light. Judge highlight shape, roughness, transparency, subsurface or transmitted light and edge response. Distinguish materials even in grayscale. Check base color and emissive maps in the intended display color space, data maps as linear data, and the output transform exactly once.
7. **Texture scale.** Use a temporary numbered checker and oblique camera pass. Compare pixels per physical unit across adjacent assets. Find reversed logos, stretched seams, collapsed UVs, repeating clusters, discontinuous grain, sliding procedural coordinates and mismatched detail size. Inspect the nearest and farthest views while moving for mip shimmer, aliasing, moiré, normal-map inversion and level-of-detail changes.
8. **Detail with a cause.** Give important surfaces a readable large shape, medium structure and only as much fine texture as the style needs. Follow wood fibers, leaf veins and fabric weave around the form. Put wear on edges and grip points, dirt under tires and wetness where water landed. Carry changes into the next scene. Avoid identical noise across every material.
9. **Illumination.** Trace each key, practical light and reflection to a source. Compare direction, penumbra, falloff, shadow bias, contact darkening and reflective surfaces across cuts. Check glass sorting, rim halos, emissive faces in darkness, blown-out highlights, black crush, banding and flicker. A bright effect should affect nearby objects with matching timing.

### C. Physical performance and effects

10. **Forces.** Identify what propels, brakes or holds each mass. Show a spring, ramp, push, thrust or other readable cause. Mark compression, lift, apex, first contact, recoil and rest. For unpowered travel check horizontal speed and vertical acceleration against the declared world. Do not ease to a stop in midair. Preserve a chosen cartoon timing consistently.
11. **Traction.** Track a wheel mark and axle center. Compare forward travel to radius times signed angle and separately measure sideways travel. Check reverse, steering, banking, airborne spin and landing. For a skid show a cause, dust or streaks, drag and recovery. Test feet and paws for sliding through stance. Check the support polygon and counterbalance before a reach.
12. **Impacts.** Inspect at least two frames on each side of collision, plus approach and settle. Verify the actual contact surfaces, momentum exchange, squash, debris direction, recoil damping and persistent damage. Disable glow briefly to see whether a press actually touches the switch. A wireless transfer needs a visible source, destination and response.
13. **Secondary motion.** Compare scarf, hair, loose straps, leaves, dust, smoke and rain against one wind field plus relative motion. Test lag, inertia, joint limits, recovery and intersections. A powered-down machine should stop active gestures. Repeated procedural cycles should vary when the cause changes.
14. **Fluids and particles.** Follow the source through the whole path. Test gravity, scale, collision, spray, breakup, flow downhill, pooling, ripples, absorption and a surface that stays wet. Avoid a solid column or a rigid disk for ordinary water. Compare particle size and lifetime to the surrounding cast. Check births, deaths, sorting and clipping at frame edges.
15. **Simulation repeatability.** Use fixed steps and deterministic seeds. Compare a stress frame rendered sequentially, after a backward seek and as an isolated shot. Compare poses and decoded images within a stated tolerance. Bake stateful effects or supply sufficient pre-roll when the results differ.

### D. Acting, staging and continuity

16. **Emotional clarity.** Play muted once. Identify what each character wants, notices, decides and changes. Check that eyes acquire the right target before the reaction, pupils converge, lids follow gaze, blinks avoid key reveals and facial motion survives the chosen lens. Verify mouth closures and asymmetry in close-up.
17. **Silhouette and framing.** Reduce to a thumbnail and compare to a full-resolution still. Trace hair, hands, elbows, wheels, props and negative space. Sweep the whole move for poles through heads, mergers with background shapes, edge intrusions, unwanted crops, near-plane clipping and occluded gestures. Confirm intentional foreground wipes. Check shadow detail as carefully as the focal object.
18. **Camera and geography.** Track screen direction, eyeline, action axis, horizon, landmark positions, travel time and parallax. Check speed changes, focus pulls, lens breathing, camera collisions and roll. Keep both cause and consequence in view long enough to read a jump, handoff or rescue. Review the camera without the performer to isolate jitter.
19. **Cut matching.** Compare the last two and first two frames, then play a short span across each cut. Check action phase, hand choice, direction, wardrobe, scale, lighting, marks, expressions and velocity. Catch duplicate poses, lost motion, one-frame resets, wandering backgrounds and mismatched audio tails. Treat loops and sequence joins as cuts too.
20. **Story state.** Keep a before-and-after record for batteries, inventories, dirt, damage, water, growth, doors, companions and other persistent facts. Every change needs an on-screen reason or a readable time jump. Check that a power transfer debits the giver and changes the receiver. Preserve the audience’s ability to see both.
21. **Graphics.** Check names, dates, units, spelling, icons, captions and mirrored text. Reserve a quiet area around every label for its full duration. Test contrast on the busiest frame, readability at phone size, duration, line wrapping, clipping and caption overlap with faces. Watch the actual subtitle track or load the sidecar. Test each requested aspect ratio separately.
22. **Specialist content.** For explanatory or scientific films check units, time scale, axis directions, legend, uncertainty, relative magnitudes, spatial alignment and cause against supplied evidence. Separate illustrative exaggeration from measured data. For fantasy, test the rules the film itself establishes.

### E. Sound and export

23. **Cue timing.** Listen to the finished mix and compare isolated stems when available. Locate actual transient onsets, consonants and visible impacts on the picture timeline. Investigate offsets over one frame for sharp, nearby effects. Account for lead-ins, propagation, off-screen sounds and intentional editorial offsets. Inspect a stressed syllable, closed lips and the return to rest. Verify voice, ambience, distance, stereo placement and room tails across cuts.
24. **Audibility.** Check at a modest listening level and in mono. Verify intelligibility, masking, abrupt edits, noise, clipping, true peak, silence and fades against the delivery brief. Distinguish a peak advisory from audible overload. Treat lightning or repeated high-contrast flashes as a separate review item. The scan below cannot certify flash safety.
25. **Encoded picture.** Watch the delivered file at normal speed. Step through flagged ranges and narrative extremes, then inspect native pixels in hard scenes for color shifts, compression damage, cadence, stair-stepping, banding, texture crawl and disappearing thin elements. Verify frame count, stream starts, duration and the first and last *visible* content, including all intended fades and tails. Repeat on alternate exports. If continuous playback is unavailable, inspect timed samples and disclose coverage.

## How to measure a pose

Use `src/measure.js` from a generated project in a temporary diagnostic module or a test. Run measurements after setting the pose and updating the camera projection. Name the physical root and relevant sockets in the project. Map the illustrative variables below to those objects. Do expensive scans outside normal rendering.

```js
import * as T from 'three';
import { measure, opening, framing, separation, texels, motion, rolling } from './src/measure.js';

const bounds = measure(T, physicalRoot, {camera});
const fit = opening(bounds, floorY, lintelBottomY);
const titleRisk = bounds.screen && framing(bounds.screen, {
  margin: 0.04, protectedRects: [titleRect]
});
const gripGap = separation(T, {node: palmSocket}, {node: handleSocket}) * metersPerUnit;
const density = texels(T, propMesh, propMesh.material.map, metersPerUnit);
const flight = motion(heightSamples, {metersPerUnit});
const tire = rolling(wheelSamples, effectiveRadius, metersPerUnit);
```

- `measure` returns world min, max and size, optional screen bounds and near clipping. Supply `include: m => ...` to exclude effects. Rectangles use normalized `left,top,right,bottom` from the upper left. `framing` reports edge violations and rectangle overlaps. Inspect the rendered mask for actual occlusion. Vertex bounds cannot model shader displacement, hidden pixels, sprites, instance-specific morphs or batched meshes. `opening` assumes Y up. Check actual surfaces for any ambiguous gap.
- `separation` accepts optional local XYZ arrays on either socket. `texels` estimates per-triangle linear texels per meter for ordinary single-material static meshes. Compare the median and 10th/90th percentiles between similar surfaces. Inspect collapsed UVs and zero-area faces. This estimate ignores filtering and directional stretch. For procedural surfaces use a known-size motif and compare rendered crops.
- `motion` takes ordered `{t,d}` rows in seconds and scene distance along one axis. Compare vertical acceleration to the intended physical model in meters per second squared. `rolling` takes `{t,x,z,yaw,angle}` with unwrapped radians, forward +Z, positive yaw toward +X, positive spin forward and a level floor. Adapt coordinates to the rig. Sample a named wheel center grounded through the interval. Inspect absolute slip and lateral displacement per step and accumulated over the move so opposite errors cannot cancel. Use the local surface tangent on slopes. Pass a scale of 1 and report scene units if metric calibration is absent.

## Review against the script

If the project has a `screenplay.json`, run `npm run script:check`. For a full film use the resulting `out/script-cues.json` with `review.mjs --notes`. The cue list uses absolute frame numbers, including transition overlaps. For individual shot renders select only events in the exported interval.

For each contact, compare approach, touch and recovery at the same lens. Check the striking surface against its target, including depth, and keep the receiver's reaction readable. Reduce glare or delay recoil if the strike disappears under camera motion. Compare at normal speed before accepting a change. A correct timestamp cannot establish that two surfaces actually meet.

## Inspect the encoded file

```sh
npm run review -- "out/film-1920x1080.mp4" --notes cues.json
npm run review -- "out/film-960x540.mp4" --width 960
node "<skill-dir>/assets/studio/review.mjs" "<export.mp4>" --film film.json --out "review-v2"
```

The last form works from an older studio project without changing it. Substitute actual paths. Use `--shot ID` only on a single-shot export. Optional notes use zero-based absolute **film** frames even for a shot. Omit `--notes` for the initial scan. Place source notes outside the generated report directory.

```json
{
  "summary": "List the viewing coverage and limitations here.",
  "events": [
    {"frame": 42, "title": "Grip closes", "severity": "Minor",
     "text": "Thumb passes through the handle.", "fix": "Move the grip socket and recheck frames 40–44."}
  ]
}
```

Open the printed `index.html` beside the actual movie on disk. `audit.json` records the export hash, technical results and local image indices. Each observation links to its original frame, neighboring images and playback. A time button seeks approximately. Use the decoded still or a lossless frame extraction for precise comparisons. The report references the movie with a relative path when possible. Keep that relationship intact. Reuse a report folder only for a fresh scan of the same file. For long projects, work per sequence and budget for full-size JPEGs.

The studio compares a same-name `.srt` sidecar to the planned caption text and timings, including partial cues in a single-shot export. Specify `--srt "path/to/alternate.srt"` if it has a different filename. Check actual layout and spoken alignment separately. For downscaled exports, compare corresponding frames at a common size and inspect sudden local differences for dropped frames or unintended edits.

The script decodes all frames and checks timestamps, expected tracks, dimensions, frame rate, count and duration. A 96 × 54 brightness scan suggests holds, jumps, near-black intervals and one-frame pops. It can miss small or color-only errors. It measures audio loudness, peak and quiet intervals if present. Investigate each lead, including intentional fades. A cue boundary in the plan does not establish audible sync. For an unrelated video without a matching manifest, use the available video viewer, ffprobe and FFmpeg directly. Do not fabricate shot timing or physical measurements.

## Resolve and recheck

Maintain a brief record per shot or shared issue with frame or range, expected behavior, observation, evidence, severity, correction and retest result. Track **blocker** for broken delivery or lost story, **major** for distracting motion or continuity, and **minor** for visible polish. Mark intentional, corrected and verified, open or unverified. Check a shared fix everywhere that asset appears. If producing, correct in scope, reassemble, reopen the new encode, verify the specific frame and play through adjoining cuts. If reviewing only, give prioritized revisions. Keep findings and limits in the handoff, without a list of inapplicable checks.
