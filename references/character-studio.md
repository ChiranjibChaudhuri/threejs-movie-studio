# Character Studio

Use the portrait starter for an image-led human close-up. The bundled example works with the saved fit even without the optional detector. It adapts Rowan's existing skinned mesh, facial targets, hair and clothes. Choose a suitable source rig for a different age, anatomy, hairstyle or costume. A fit cannot reconstruct those from a picture.

## Fit the actor

From a new portrait project run `npm ci --ignore-scripts`. For new fits only, install the pinned detector and run the local analysis.

```sh
npm --prefix casting ci --ignore-scripts
node casting/fit.mjs
npm run preview
```

The first fit downloads a checksum-pinned [MediaPipe Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker?tab=Web) model from Google. Use `--offline` after that. The browser processes the reference panels locally with CPU WASM. The actual movie uses the selected WebGL or WebGPU adapter. Keep the optional model cache and reference imagery out of shared deliveries unless distribution is intended.

Place the approved sheet and any separate concepts under `reference/`. Describe their crops in `reference/cast.json`, or pass a different config filename under that directory with `--config other.json`. Each rectangle gives left, top, width and height as fractions of the whole image. A rectangle array alone uses the default image. A panel can supply its own file.

```json
{
  "image": "Rowan.png",
  "front": [0, 0, 0.333333, 0.5],
  "poses": {
    "concern": [0, 0.5, 0.333333, 0.5],
    "recognition": {"file": "Discovery.png", "rect": [0, 0, 1, 1]},
    "relief": [0.666667, 0.5, 0.333333, 0.5]
  }
}
```

- Choose a neutral frontal face with open eyes looking forward, relaxed closed lips, even illumination and little lens distortion. Use the same actor in the emotion panels. Crop to one clear face per panel. Reject accidental mirroring, large changes in head angle and occlusion. Profile and three-quarter views guide visual inspection. Only the front view drives shape.
- Inspect `out/casting/measurements.json` for source hashes, crop coordinates, target proportions and clamped dimensions. The fit uses a 63.2 mm eye baseline and a neutral calibration of the stock actor. It changes jaw and cheek widths, chin length, lip width and height, mouth position, nose width, length and estimated projection. These are bounded relative estimates. Recalibrate for a different mesh. Keep the front, profile and expression extremes believable even if a closer 2D match is possible.
- Choose **Character Studio** in the preview header. Load `out/casting/character.json` as a candidate, inspect front, three-quarter and profile, test each named expression, vary its intensity and close both lids. **Reset** returns to the film cast. The candidate stays in the browser until a reload or reset. Inspect the hairline, neck, lashes and lips at full size.
- If the candidate works, run `node casting/fit.mjs --offline --apply` with the same config. This recomputes the fit and replaces `src/shared/character.json`, backing up a changed previous fit under `out/casting/`. It leaves the GLB and film keys untouched. Keep pose names in sync with the shot or remove unused pose references before applying. Restart preview, run `npm run check`, then `npm run boards -- --width 1280`. Revisit the acting and light under the shot lens.
- **Export rigged bust** creates a neutral GLB of the currently displayed fit. It retains the source skeleton, skin weights, expression targets, separate eyes, fitted head, hair and upper garment. It omits film animation and WebGL-specific shading. Import as a separate asset. The procedural portrait loader expects the original model and would apply its modifications twice to an already fitted export.

## Direct the face

In `film.json` each portrait beat may include a named reference pose alongside the built-in mood.

```json
{"at": 1.92, "mood": "surprise", "pose": "recognition", "poseMix": 0.66, "amount": 0.88, "set": {"jawOpen": 0.145}}
```

The fitter subtracts resting activity and estimates lip separation. `poseMix` ranges from 0 for the authored mood to 1 for the detected channels and defaults to 1 with a named pose. `amount` scales that mix. `set` takes precedence on individual channels. Gaze, blinks, cheek coupling, speech and body timing remain under timeline control. Compare the eyes and mouth throughout the transition, including blink and consonant frames. A subtle concept may need stronger authored keys.

The WebGL example adds small skin variations, folds that respond to the brow and cheek, lid shading, a corneal cap, curved hair ribbons and a knit crew neck. The shot uses an artistic catchlight. The path-traced material pass shares geometry and acting but omits the WebGL shader hooks. Verify those two looks separately.
