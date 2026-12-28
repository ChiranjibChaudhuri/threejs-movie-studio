# Realistic human performance

Use `--duel` to see these systems together. Use `--portrait` to test a single fitted face under softer lighting. New projects include the reusable modules in `src/shared`. Older films keep their own copy of the engine. Create a new project alongside the original and port its stage edits deliberately.

## Direct a take

The duel sets these fields in `film.json`. Shot-level `human` keys override individual film-level keys. A shot that overrides `pair` replaces the whole pair object.

```json
{
  "human": {
    "detail": "high",
    "motion": "natural",
    "costume": "martial",
    "capture": "media/boxing.bvh",
    "faces": [
      "media/rin.json",
      "media/vale.json"
    ],
    "skin": true,
    "pair": {
      "takes": [
        "media/parry-20.bvh",
        "media/parry-21.bvh"
      ],
      "contact": [
        0.4,
        0.4
      ],
      "frame": 58,
      "point": [
        -0.655,
        1.5,
        0.058
      ],
      "normal": [
        0.72,
        -0.36,
        -0.59
      ],
      "spacing": 0.116
    },
    "dynamics": "full"
  }
}
```

- `human.motion` set to `authored` bypasses both motion captures. Turn off just the solo or paired track with `capture: false` or `pair: false`.
- Set `faces` to `false` to compare the underlying sculpts. The portrait uses the first entry. For the duel supply both actors in stage order. The armor costume does not use facial profiles.
- Set `dynamics` to `cloth` for belts and head ties, `full` for cloth and hair guides, or `false` for lightweight authored motion. The martial costume uses these settings. The portrait and hiker have separate rigs.
- Set `skin` to `false` to bypass the custom tissue shader. The duel still uses its color grade. The portrait uses the tissue shader by default in WebGL.

### Shared motion

For a new encounter, pick two BVH files with a common origin, axes, scale and Y-up convention. Mark the same event in both sources in seconds. `pairedCapture(a,b,contact)` in `paired.js` evaluates each clip at its own sample rate. The returned `sample(secondsFromContact)` yields wrist, shoulder and pelvis displacement in a shared basis scaled to a 51 cm torso. Pass a fourth argument to select the two source hand joints. Use `motionCapture(text,names)` for rigs that need a joint map.

The duel uses a short paired high-five capture for the approach, contact and withdrawal of a parry. The solo capture supplies boxing movement. The remaining choreography, including the kicks, is directed. In `parry.js`, `frame` is absolute on the stage's 24 Hz clock. The `point` is a world-space centre in metres, `normal` is the line between wrists, and `spacing` is the distance between wrist pivots. For the example it is 116 mm at frame 58. Allow at least 0.125 seconds of source on each side of the contact. Blend before IK, then measure the solved wrists in `npm run check`. A discrepancy over 12 mm reports a reach problem. Check planted foot slip and limb rotation in the same report. Wrist spacing alone cannot prove that the knuckles touch cleanly.

### Scan fitting

Start with a neutral, closed-mouth OBJ in a consistent unit system, with the full face visible from the front. Record the two eye centres on the surface and the centre of the chin just above its lower edge. Left and right are as seen by the viewer. Keep landmarks in the OBJ's coordinate space.

```sh
node import-face.mjs neutral.obj landmarks.json media/lead.json
```

Set `human.faces` to `["media/lead.json"]` in a portrait project. For another actor use a new output file. The importer refuses to overwrite existing profiles. It projects triangle depth into an eye-aligned 81 × 81 grid and ignores textures. `fitFace` deforms Rowan's neutral geometry before animation. Eye and lip margins are protected, and bind weights, UVs and relative morph deltas remain on the same vertices. Inspect the profile, closed lids, lip seal and jaw at full size. This is a frontal contour transfer. The back of the head, complexion, teeth, skeleton and expressions still come from the rig and its art direction. Other head meshes require their own bind-space mapping.

The following calibrations reproduce the two supplied profiles from the LOD0 OBJ files in [HSRD-100](https://huggingface.co/datasets/digitalrealitylab/HSRD-100/tree/30afa4d7d40a2096bd9394c1d62a27002928a381). Save one object as `landmarks.json`. Use the archives ending in `-Scan-LOD0.zip`.

**Vale** uses HSR0040-Body-004.

```json
{"left":[0.0392,0.0151,1.7263],"right":[-0.0256,0.0172,1.7263],"chin":[0.0084,0.0285,1.603]}
```

**Rin** uses HSR0042-Body-003.

```json
{"left":[0.1064,0.15,1.6838],"right":[0.0384,0.1454,1.6838],"chin":[0.072,0.1667,1.561]}
```

Studio writes the bundled scan and motion credits into the exported movie's comment metadata based on the supplied filenames. If you rename or replace assets, update `credits.mjs`. Retain the attribution in [NOTICES.md](../NOTICES.md) with redistributions, including in the credits for films that use the derived profiles.

### Cloth and hair

Use `bakeDrape({rest,columns,drivers,hz,wind,drag,stiffness,floor})` from `drape.js`. Supply rest positions as a row-major array of Three.js vectors. Pin the top row to a moving transform. A single column makes a hair guide. Each driver supplies `position`, `quaternion` and optional `spheres` with `center` and `radius` in the same space. The duel includes lateral travel through `offsetZ`. Bake after body IK, before the first draw. Evaluate `sample(seconds)` in any order. The martial rig bakes at 72 Hz and interpolates the result onto denser render meshes.

This is a constrained particle solver with gravity, damped inertia, wind, distance constraints, a floor and body proxies. It does not handle self-collision, strand-to-strand contact or arbitrary garment patterns. Review turns, frozen poses and fast changes of direction. Adjust proxy radii and pin placement before increasing resolution.

### Skin and camera

Use a shot-level lens for final rendering. The radius and aperture are in metres, and the shutter is in degrees.

```json
{ "lens": { "samples": 6, "shutter": 54, "aperture": 0.002, "skinRadius": 0.0034 } }
```

Use a longer shutter for quieter acting. For fast action, check repeated silhouettes and reduce shutter angle or increase samples. Set `lens.focus` in metres for manual focus in the duel. Otherwise the camera follows the aim point. Use `--draft` to bypass lens integration and the diffusion pass. Body and face simulation still run.

The WebGL skin shader varies pore detail with pixel size, keeps specular highlights, and approximates transmitted light through thin tissue. A two-pass, depth-aware diffusion kernel spreads red farther than blue. Negative alpha marks skin in a linear floating-point render target. The cinema pass integrates the actual moving geometry at several shutter times and off-axis lens positions. A custom presentation callback can grade that result once. The duel uses this for bloom, flashes and grain. An explicit generic grade or fade uses the common post processor instead. This screen-space scattering approximation has no offscreen light transport. The portrait's separate WebGPU tracer uses its own material path. The duel renders in WebGL2.

For a final check, render one close-up, one contact and one fast turn. Check them at delivery size and in motion, then run the full edit and `node review.mjs out/film-1920x1080.mp4` with the actual output filename.
