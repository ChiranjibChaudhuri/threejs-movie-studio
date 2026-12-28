# Hardware, lighting and preflight controls

For a new human close-up run `node "<skill-dir>/scripts/create.mjs" "New take" --portrait`. From the new project run `npm ci --ignore-scripts`, `npm test` and `npm run check`. The default starter still supports its original audio and captions. Work in a copy when upgrading an older studio production. Keep the original film, media, cast, stage logic and approved exports. Merge the shared modules and CLI together. Verify one shot before migrating more.

## Choose and verify hardware

Run `npm run gpu` to inspect the managed browser's WebGL renderer and WebGPU adapter in `out/gpu.json`. Automatic mode requests a high-performance browser process and context. On Windows it also checks the local NVIDIA driver utility when present. When the studio detects an NVIDIA GPU it verifies the active vendor on the created WebGL context or WebGPU device before rendering. An unexpected fallback stops the export. Browser sessions are temporary and leave global graphics settings unchanged.

- To require NVIDIA explicitly use `npm run render -- --gpu nvidia --encoder nvenc`. On NVIDIA, automatic encoding tests FFmpeg's H.264 NVENC support at the target dimensions. If the probe fails it reports a switch to libx264. An explicit NVENC request fails rather than switching encoders. Use `--encoder x264` for the portable software encoder. The rendering and video encoding decisions are independent.
- `--gpu default` lets the system choose the adapter. For software WebGL use `--software` or `--gpu software`. Software mode cannot trace. Windows systems with a detected NVIDIA card open a managed browser for preview. Use `--serve-only` if a different process will open the local URL. A regular browser may select a different GPU and fail verification.
- Verify actual hardware in the board manifest, traced frame metadata, or the MP4's `.quality.json` and review. Browser and driver identifiers may be redacted. Model names come from browser inventory only when the reported vendor has one matching device. On multi-card systems the vendor check cannot select a specific card of the same make. GPU identity, driver when available and encoder settings enter the picture cache key.
- The tracer runs WebGPU compute shaders. Adapter selection alone cannot demonstrate use of dedicated RT cores. Compare the same shot, resolution, sample count and bounce settings. Report cold and reused-device times and distinguish tracing time from file writing and encoding.
- On a single NVIDIA card with supported driver telemetry, the CLI samples `nvidia-smi` every five seconds during capture. A positive software or hardware thermal slowdown flag triggers a warning and a bounded 1.5 second rest before another frame. The report records peak sampled temperature, slowdown samples and pause duration. Driver limits remain in control. Treat timings under thermal slowdown as variable. For long productions, use low-resolution or draft boards first and reserve tracing for selected frames.

## Direct a performance

- Each portrait shot uses a `performance` track and a `body` track. See [performance](performance.md) for poses and speech. Key time is continuous seconds including the shot offset. Do not rebase one track without the others.
- Set `performance.muscleMix` between 0 and 1. A smile raises each cheek, and the cheek tightens the corresponding lower lid. Blinks suppress squint. Keep the mix low when the rig already includes those actions. Set `mouthLag` in seconds for a delayed reaction. Check M, B and P closures over the smile.
- Provide each body row as five finite values in order of time, pitch, yaw, roll and chest pitch. The angles are radians. Optional `breathing` has chest-pitch amplitude in radians, period in seconds and phase in radians. Use zero amplitude for a held breath. The stock actor uses 0.0024 radians over 3.9 seconds.
- Run the shot check before a costly capture. The bundled actor checks anatomy and every required named speech shape on the actual model. Missing controls halt the draw before changing any weights. For another rig, use the actor's own aliases and inspect shapes on the face itself. Test a silent gap, a consonant closure and an open vowel before approving dialogue.
- In WebGL, `skin.js` adds a warm wrapped diffuse approximation, local variation in roughness and procedural wrinkle normals driven by brow lift, brow compression and cheek action. It approximates scattering at the surface. It has no volumetric transport. The example uses bind-space masks for this particular mesh. Author new masks for a different face. Inspect lashes, corneal reflections, teeth, throat and hair edges at the intended size.

## Direct the light and lens

A portrait shot can contain the following fields.

```json
{
  "lighting": {"key":0.62, "fill":0.72, "rim":0.86, "environment":0.17, "yaw":0},
  "lens": {"samples":4, "focus":0.837, "aperture":0.0011, "shutter":110, "skinRadius":0.00185}
}
```

Use `lighting.hdr` with a project-local equirectangular Radiance file such as `/media/hall.hdr`. The generic room environment is the default. Yaw is in radians. Use the same light settings across matching cuts. For a closer renderer comparison set `lighting.matched` to true and remove the HDR field. This shares the area lights and solid backdrop, omits the directional and ambient setup, and keeps the same pose and framing. The WebGL skin shader, hair alpha, lens samples and path transport can still differ.

The meadow, portrait, performer, dispatch and alpine starters share thin-lens and temporal sampling. The duel uses its own WebGL2 finishing pass and camera. See [Human movement](human-motion.md) for its controls. Focus is axial distance from the camera. Aperture is a radius in scene units. Shutter is degrees of a frame from 0 to 360. Use 2–64 samples when either blur is enabled. A centered shutter samples the rig, camera and action between integer frames, clamping at each cut. Samples combine in a floating-point linear buffer before display conversion. For another perspective stage call `cinema(renderer,scene,camera,direct)` and use the returned draw and dispose methods. The direct function must pose the entire scene at fractional times without rendering. Release the stage's own resources separately.

Set `skinRadius` in world units; it defaults to `0` (disabled). On the metre-scale portrait starter `0.00185` applies a 1.85 mm screen-space diffusion profile. The WebGL skin shader marks skin depth in a floating-point target. Two linear-light passes spread red further than blue, reject other surfaces and limit smoothing across depth edges. This models visible surface diffusion. It cannot reconstruct transport through hidden tissue. Set the radius to zero to inspect the underlying surface.

Optional `shot.grade` adds composable linear-light post-processing before tonemapping (`src/shared/post.js`): `ao` (`strength`, `radius`, `bias`), `atmosphere` (`density`, `color`, `sunScreen`, `rayStrength`, `rayDecay` for depth fog and volumetric light shafts), separable `bloom` (`threshold`, `strength`, `radius`), `exposure`, `contrast`, `saturation`, `temperature`, `tint`, `lift`/`gamma`/`gain`, plus display-space 3D `.cube` `lut` (`{"url":"/media/look.cube","intensity":1}`), `vignette` and deterministic seeded `grain`. `npm run match` now works on any shot with `study.zones`, optimizing either `lighting` (`key`, `fill`, `rim`) or `daylight` (`power`, `sky`, `exposure`).

Preview and `--draft` skip lens sampling and screen-space diffusion. Draft boards and renders have a separate filename suffix. Inspect the full render to judge softness and highlights. Increase samples if the motion breaks into multiple outlines. Reduce the aperture if the far eye loses focus accidentally.

## Direct from images

1. Use provided art first. If a new guide is needed, use the host's image-generation tool with the [sheet prompt](performance.md) and the approved design or neutral render. Save the generated image and its prompt under `reference/`. The sample includes a generated six-panel sheet. The local render commands do not send images to a service.
2. Configure `study` and one or more analogous [measurement zones](rendering.md) on the intended poses. Run `npm run boards -- --width 960`. The manifest lists the current files, lighting flags and performance diagnostics. Inspect reference crops and uncropped PNGs.
3. Run `npm run match -- --shot Doorway --width 640` for the portrait. The search measures the baseline and tests lower and higher key and fill settings in sequence. It scores the mean absolute difference of median display luma over the selected zones. Inspect `out/match-shot-Doorway-640x360/proposal.json` and its pass folders. The search leaves film.json intact. Inspect pupil brightness, highlights and skin hue before transferring the preferred lighting object. Keep the approved choice if it reads better. Rebuild final boards and check adjacent frames.
4. Each successful run publishes a fresh snapshot. Prior runs in `out/history/` and interrupted work under `out/cache/` may contain old designs. Keep them private. A failed build leaves the earlier published snapshot unchanged.

## Trace a moving proof

```sh
npm --prefix ./trace ci --ignore-scripts
npm run trace -- --shot Doorway --frame 52 --count 3 --width 320 --samples 32 --denoise
```

Count defaults to 1. A larger count must fit the selected shot. The portrait reuses its renderer, actor and device within the sequence. Each pose rebuilds acceleration structures, resets accumulation and verifies minimum samples per pixel. Custom stages without a `poseFrame` callback reload for each frame. Every frame writes its raw PNG and metadata. A sequence adds a silent H.264 MP4 at the edit frame rate. Filtering uses FFmpeg non-local means for separate PNGs and light spatial and temporal smoothing on the filtered sequence. Compare against the raw frames for ghosting and lost texture. Low samples can still look grainy. The path tracer evaluates an instantaneous pose and does not integrate the WebGL shutter. Use [rendering options](rendering.md) for supported stages and limitations.

## Verify before delivery

`npm run check` writes `out/check-*.json`. The portrait checker poses the actual rig at each integer frame with texture decoding skipped. Look for unreachable gaze, head turns over 300 degrees per second, overdriven jaw, bone length drift above 2% or discontinuities at adjacent cuts with matching offsets. These are review signals. For other stages add a Node module at `checks/<stage>.mjs` exporting `inspect(cut,film)`. Return a result object, an events array with absolute frame and title, and optional first and last states as in the bundled checker. Exclude intentionally stretchy segments in `skeletonCheck`.

Render with `npm run render -- --width 960`. Run `npm run review -- out/film-960x540.mp4 --width 960`. Keep the corresponding .quality.json next to the export. The review imports events only when the file digest matches and gathers neighbouring frames. Inspect the picture, motion and mix even when the automated checks pass.

From the skill source, `node scripts/smoke.mjs <starter>` accepts `default`, `portrait`, `performer`, `dispatch`, `alpine` and `duel`. Each builds a temporary project, tests the actual film, replaces boards, renders a short edit and reviews the MP4. GitHub Actions runs all six with software WebGL. Append `--gpu` locally on hardware for adapter verification (plus WebGPU trace checks on `portrait` and `performer`).
