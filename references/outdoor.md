# Outdoor cinematography and native rendering

Use the alpine starter when a film calls for procedural mountains, an outdoor daylight study or a side-by-side renderer test. Three.js remains the authoring and preview system. Blender is optional. No part of this starter needs a photograph, generated reference, sky plate or imported texture file.

## Start a project

```sh
node "<skill-dir>/scripts/create.mjs" "Alpine" --alpine
cd Alpine
npm ci --ignore-scripts
npm run check
npm run boards -- --width 960 --gpu nvidia
npm run preview
```

The silent starter is an eight-second hike at 24 fps, framed for 16:9. The example covers 192 frames. The camera easing and trail extent assume that duration. Assign sound in film.json if needed. The stage keeps sky, mountains, terrain, water, plants, backpack and character editable. All lengths use metres. Sky and mountain distances are artistically compressed.

## Direct sunlight and materials

Use the shot’s `daylight` object in film.json. Set azimuth in degrees from +Z toward +X. Elevation runs from the horizon to 90 degrees. These settings control the directional light, sky lobe and leaf backlighting. Power scales the direct light. Sky scales the analytic sky’s radiance. Exposure is a positive linear multiplier. Haze and wind are nonnegative. The probes switch is boolean.

In WebGL, the renderer uses a prefiltered environment from the procedural dome. With probes enabled, it also bakes a grid of 5 × 2 × 2 samples around the trail, including one extra bounce pass. The bake omits moving costumes, bending plants and petal instances. Direct shadows remain live. Adjust the grid in src/shared/daylight.js if the new subject leaves the trail. A sparse grid can leak light across hills and cannot represent a moving occluder. The sky uses an analytic gradient and warped clouds. The air uses distance fog. Neither is a full volumetric weather simulation.

Use the original walk to check bearings. Frames 84 and 100 contain foot strikes. Edit the path and timing in src/shared/climb.js, the rig and pack dynamics in trekker.js, and the planting, wind and leaf geometry in orchard.js, garden.js and growth.js. The pack is a damped second-order response to the gait and can be evaluated on a seek. There is no full cloth simulation. Keep the pole length, toe pivots and sole height consistent when editing the hill. Run the contact check after every gait change.

## Choose a renderer

For the browser movie, use Node 22 or later, Chrome or Edge with WebGL2, FFmpeg and ffprobe. The managed NVIDIA option requires the selected vendor and the explicit encoder option requires NVENC. Omitting both allows automatic hardware selection.

```sh
npm run boards -- --width 3840 --gpu nvidia --exr
npm run render -- --gpu nvidia --encoder nvenc
npm run review -- out/film-3840x2160.mp4
```

The boards command writes PNG review frames plus half-float OpenEXR files from the accumulated linear buffer before display mapping. The EXR switch requires a stage exposing `linear()` from cinema and a multi-sample lens. Preview and draft use a single sample. The browser master uses AgX and the configured exposure. The player shows a fast approximation of depth of field and motion by skipping the extra samples.

For selected native renders install Blender (tested on 5.3) with Cycles and a supported NVIDIA driver. Set BLENDER_BIN to the absolute path of the Blender executable or use `--blender`. On Windows the launcher searches standard Blender Foundation folders. Otherwise it uses blender on PATH. The renderer starts a separate background process with factory settings, verifies a Cycles OptiX device and disables the CPU as a tracing device. Use `--device CPU` to request CPU rendering. No preferences are saved.

```sh
npm run cycles -- --shot Blossom --frame 96 --width 960 --samples 8
npm run cycles -- --shot Blossom --frame 84 --count 24 --width 960 --samples 12 --exr
npm run cycles -- --shot Blossom --frames 0,96,191 --width 3840 --samples 12 --exr
```

Use `--frames` for distinct local frame indices in one session. Use `--frame` and `--count` for a continuous range with audio. The defaults are one 960-wide frame, a 16-sample cap and four bounces. Every run writes a unique folder in out. A continuous range of at least two frames adds movie.mp4, a clipped mix when the source has sound, a review manifest and a movie quality sidecar. Run the printed review command. The review manifest describes this cut for the audit script. The original project is the editable source.

Cycles uses its own aperture model and AgX implementation. It renders the centre of each frame by default. Set `--shutter-samples 2` or higher to evaluate poses within the configured shutter, accumulate linear exposures and apply the display transform once. This multiplies cost. The sample cap applies to each subframe. `--raw` disables the normal and albedo guided denoiser. Compare adjacent moving frames because a spatial denoiser can flicker. `--exr` retains linear output. The JSON report separates pose update, render and finish time. Thermal polling is best effort on a single NVIDIA GPU. A driver-reported slowdown triggers a bounded pause before a frame. Frame timing excludes these pauses and initial loading.

For a browser path trace, install the optional locked packages. Start small. A large geometry binding requires a capable adapter, independently of pixel dimensions. The studio requests at most 512 MiB per storage binding and respects the adapter’s maximum. Do not claim use of dedicated ray tracing cores from the browser adapter name.

```sh
npm --prefix trace ci --ignore-scripts
npm run trace -- --shot Blossom --frame 96 --width 320 --samples 8 --gpu nvidia
```

WebGPU updates plant vertices from the original rest pose before rebuilding or refitting acceleration structures. It uses an in-memory radiance field computed by the same sky function. The tracer reads standard and physical properties. Custom WebGL relief, current screen fog and transmission patches do not transfer one to one. Treat this as a separate proof. Do not call the WebGL movie a path trace.

## Adopt the native renderer in a new stage

Implement `buildWorld({ width, height, seed, shot, fps })` as a Node-compatible function that returns a scene, perspective camera, daylight object, directional key and absolute-time `poseFrame(timing)`. Expose separate `build` and `buildTrace` functions for WebGL and WebGPU. Use the alpine stage as the working example. Keep the timeline in Three.js. Set the pose, lens focus and transforms from each sample, including fractional times. Bake deterministic simulations up front.

The native adapter writes shared geometry once and stores a matrix per visible mesh and sample. It converts the Y-up scene to Blender Z-up with a proper rotation. Static instanced meshes are combined. For changing instance transforms set `mesh.userData.animated = true` and keep instance count constant. Both daylight (`day` + `key`) and multi-light/interior stages (`RectAreaLight`, `PointLight`, `SpotLight`, `DirectionalLight`, `.hdr` worlds) are supported. Readable in-memory textures (`DataTexture`) export as PNGs wired to Principled BSDF with UVs, `emissive`, `opacity`/`transparent`, `ior`, `transmission` and `clearcoat`. For textured GLBs in Node, use `loadGlbForCycles(filePath)` from `cycles/export.mjs` to preserve embedded PNG/JPEG/WebP bytes losslessly without DOM decoding. Pass `--resume` to skip already-rendered frames, `--aov` to write 16-bit multilayer EXR passes (Z, Normal, Diffuse/Glossy Color, AO), or omit `--shot` on a multi-shot film to render and assemble the full edit.

Use Standard or Physical materials with base colour, vertex colours, roughness, metallic response and optional sheen. The named surface recipes are gear, cloth, skin, bark, petal, leaf, forest, rock, snow, ridge, bank, soil and water. Set `material.userData.role`. Sky uses an emissive dome from the shared sky function. A role selects a corresponding Blender node recipe. It does not translate arbitrary GLSL. Diffuse sky fill, analytical haze, water detail and indirect light can differ between the renderers.

This adapter samples skinned and morph-target positions after each pose, including fractional exposures for lids and expressions. Set `mesh.userData.deforming = true` on a CPU-deformed mesh with stable topology. Supply fresh positions on each seek. The adapter writes 12 bytes per vertex per sample for these meshes and recomputes smooth normals in Cycles. Geometry is baked for rendering. It does not deliver an editable Blender armature. Procedural wind and skinning on the same mesh, textured GLBs, custom shaders without a recipe, changing topology, material animation and additional lights need their own conversion pass. It does not convert the portrait and red panda stages automatically. Keep their original render routes. Validate the first native render and a moving pilot at the actual camera before promising a final.

## Verification checklist

- Verify the requested adapter and encoder separately. Compare the native GPU entry with the browser hardware report.
- Check the original frame, a second sun angle, a native-size highlight and a moving leaf cluster. Look for light leaks, banding, clipped edges, dark refraction and denoising trails.
- Inspect boot and pole contacts through a complete step. Recheck after a seek and on a repeated run.
- Keep the source configuration with the master. When handoff is requested include the stage, shared modules, cycles directory, mix.mjs, CLI, lockfiles and authorized audio. Exclude dependency folders, private sound data and render caches.
