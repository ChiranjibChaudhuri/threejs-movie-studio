# Rendering options and reference matching

Choose by the problem the shot exposes. Keep the production timeline, acting data and camera in one place. Test changes at the same time, size, pose and lens. If lighting or materials must differ between renderers, record those differences. A fast proof of a still says little about the cost or stability of a whole sequence.

For a ready-to-run procedural world, linear HDR boards, the optional OptiX renderer and a list of supported surfaces, see [Outdoor cinematography](outdoor.md).

## Direct a cinematic environment

1. Establish a reference view and brief. Read horizon height, lens compression, silhouettes, perspective, source direction, relative scale, brightest practical, darkest readable surface and near-to-far color shift. Pick a story action and the space it crosses. For a reference sheet choose a specific panel.
2. Block the terrain or room at real scale. Place foreground occluders, middle action and distant landmarks on distinct depth planes. Check parallax during a move. Build the large light shapes before fine detail. Aim the sky, shadow direction, reflective environment and bright windows consistently.
3. Calibrate assets. For outdoor image-based lighting, inspect the horizon, dominant sun and reflection direction in a local HDR. Check [Poly Haven assets](https://polyhaven.com/license) for environments, models or materials, and [ambientCG](https://docs.ambientcg.com/license/) for seamless material sets. Keep the specific asset source, license and physical tile size. Use authored UVs or world-space projection on static terrain. On deforming meshes prefer stable UVs. Vary roughness before albedo, follow water flow, contact and wear. See [surface setup](performance.md#light-and-surface).
4. Add only motivated atmosphere. Compare clean and misted frames. For fog on a level set start with scene fog. For shafts or layered clouds that need volume, use a bounded depth-aware GLSL pass. Stop at opaque depth, integrate extinction along the ray and attenuate incident light in shadow. Test thin silhouettes, low sun angles and seek stability. For animated weather use a common wind field and absolute time.
5. Preserve linear values until a single display transform. If adding lens effects, keep the nearest eye in focus, test depth discontinuities at lashes, hair and fingers, protect bright details and sample a moving edge across frames. A still should survive with bloom and grain switched off. For motion blur prefer time samples constrained to one cut when camera reprojection misses character motion. Reset accumulation across poses and cuts. Use the same settings in proofs and final capture.
6. Compare the render, fix the biggest mismatch, then check adjacent frames. For more environment techniques consult [Three.js Cinematic Scenes](https://github.com/michaelheina/threejs-cinematic-skill-for-agents/tree/main/skills/threejs-cinematic-scenes). Its environment and reference workflow inspired the zone measurements below. Use this studio's project, capture and sound contract.

## Measure selected areas

With [study boards](studio.md#human-close-up-and-visual-comparison), add optional `zones` to the shot's `study` object. Select analogous surface areas separately in the full guide image and the uncropped full rendered frame. Coordinates are normalized left, top, width, height. In a multi-panel guide include the offsets of the selected panel. Retarget or remove zones after changing composition, frames or guide.

```json
{
  "reference": "Rowan.png",
  "frames": [9, 53, 109],
  "zones": [
    {"name":"Forehead","frame":53,"guide":[0.466,0.566,0.05,0.04],"render":[0.458,0.243,0.055,0.056]}
  ]
}
```

`npm run boards` writes `<id>-zones.json` next to the comparison. It samples a 64×64 grid per patch, skipping transparent pixels. RGB means and luma percentiles p10/p50/p90 describe displayed sRGB values on a 0–255 scale. Positive median delta means the render is brighter. Compare key and fill separately. Large changes near a moving edge often indicate a bad patch. This is a diagnostic for light and color. Judge identity, expression, framing and motion visually.

## Optional WebGPU path-traced still or sequence

Use a fresh `--portrait` project or a stage that exports `buildTrace`. Regular preview, boards and MP4 capture use WebGL and need only the base dependencies. In the project folder with Chrome or Edge and a working WebGPU adapter, run the following. Install the optional packages once per project.

```sh
npm ci --ignore-scripts
npm --prefix ./trace ci --ignore-scripts
npm run trace -- --shot Doorway --frame 109 --width 480 --samples 8
npm run trace -- --shot Doorway --frame 109 --width 480 --samples 512
```

For a moving example use `npm run trace -- --shot Pass --frame 36 --count 6 --width 640 --samples 16 --resume --denoise --temporal --sharp` in a `--dispatch` project. Use `--resume` on the first run and subsequent attempts to reuse verified, complete raw tiles. A change to source, film settings, adapter, tile layout or samples invalidates those entries. Use `--force` with `--resume` to recompute them. Ensure there is space for the tiles and output files. `--temporal` needs at least five consecutive frames and filters the encoded sequence across time. Inspect a fast blink or spinning object for smearing. Compare with the individual frames before accepting the sequence.

The frame is zero-based within the shot. Width must be even. Start small. An 8-sample run checks the pipeline, higher counts reduce noise. Inspect `out/trace-<shot>-f<frame>-<width>x<height>-<samples>spp.png` and the matching JSON for GPU vendor, elapsed time and achieved minimum samples per pixel. Keep the raw result. The default is three bounces. Choose 1–16 with `--bounces`. For a perspective camera, `--tiles 2` renders a 2×2 grid at native pixel density. Grid sides of 1–8 must divide both dimensions. At 3840 pixels wide and above, the default is 2. Select `--tiles 1` for a custom or orthographic camera. Add `--sharp` for a separate luma-sharpened copy. See [the UHD example](performer.md#native-uhd-and-path-tracing). For optional FFmpeg filtering and adjacent frames, see [Studio 2 controls](studio-2.md). Check temporal stability in motion. For an unavailable adapter use normal boards and report the limitation. Do not force software mode for a WebGPU proof.

- This integration uses [three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer) with its own pinned lockfile. Keep its BVH library and Three.js revision compatible. Test any update on a material chart and a deformed character. Use `--count` to render a range within one shot. The proof MP4 is silent. The standard movie command handles the full edit, audio and captions.
- To adapt another stage, export an async `buildTrace({ renderer, width, height, seed, shot, frame, fps, t, time, u })`. Build a Three.js scene and camera, sample all animation at those times, and return `{scene, camera}` before drawing. The trace page maps `three` to the WebGPU build. Dynamically import WebGL-only dependencies in the ordinary build. Use standard or physical meshes, supported lights and real geometry. Rebuild dependent transforms for each pose. The portrait stage shares direction and geometry, converts the inside-mouth material, changes softbox intensities and uses a solid background in place of sprites and room reflections. Its two images compare treatments, not identical lighting.
- For indirect light, colored bounce, glass or complex reflections, compare a small representative still and nearby poses before budgeting a new render path. For stiff acting return to rigging, timing and eye contact. A shader cannot restore missing facial topology.

## Optional tools by need

- [Crucible](https://github.com/codepawl/crucible) can inspect GLB geometry and author separate scenes. Keep it in a separate package folder when its Three.js peer version differs. With its CLI available, `crucible inspect "media/rowan.glb" --json` is a read-only geometry check. Open boundaries on hair or clothing can be intentional. Confirm skin weights, morph names and texture assignments in Three.js. Keep the original rig when trying any interchange. Test a prop before entrusting a whole cast to an exporter.
- [SSWorld](https://github.com/DataArche/SSWorld) suits geographic scenes. Verify coordinate reference system, units, vertical datum, observation date and source data before using a terrain or hazard visualization as evidence. Label artistic simulations.
- [PlayCanvas Stage](https://github.com/playcanvas/stage) is useful when collaborators need visual selection and camera feedback in a PlayCanvas app. [Cadra](https://github.com/YASSERRMD/Cadra) is an alternative authoring timeline. Prefer an existing production's editor. Test a single shot and interchange before migrating.
- [Mixamo](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html) can supply authorized humanoid body motion. Retarget the skeleton, correct foot contacts and preserve separate facial animation. Check redistribution terms before packaging any raw assets.
