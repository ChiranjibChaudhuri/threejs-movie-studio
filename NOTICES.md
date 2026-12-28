# Three.js Movie Studio notices

The [MIT License](LICENSE) covers the Studio's original software, skill instructions, documentation and starter code. Keep the copyright and permission notice with copies or substantial portions of that software. The Studio license does not set the license for your own screenplay, new assets or rendered movie.

## Sample media

Paths below are relative to a generated project. In the repository, look inside the named starter under `assets/`. Only the files bundled with your starter apply.

| Starter | Files | Origin and use |
| --- | --- | --- |
| Portrait and Duel | `media/rowan.glb` | Released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The original source, hash and asset credits are in `reference/Avatar-license.md`. |
| Portrait | `reference/Rowan.png` | AI-generated acting sheet based on renders of the CC0 Rowan model. |
| Performer and Dispatch | `reference/Fern.png`, `reference/Fern-rear.png`, `media/Fern.glb` | AI-generated character views and the rigged model built from them. The prompts and fitting data accompany the views. |
| Portrait and Duel | `media/rin.json`, `media/vale.json` | Modified 3D surface data from Digital Reality Lab, [HSRD-100](https://huggingface.co/datasets/digitalrealitylab/HSRD-100) (2025), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See credits below. |
| Duel | `media/parry-20.bvh`, `media/parry-21.bvh` | [Carnegie Mellon Motion Capture Database](https://mocap.cs.cmu.edu/), subjects 20 and 21, take 11, [BVH conversion by Bruce Hahne](https://github.com/una-dinosauria/cmu-mocap/blob/09a07f54f3bbb58797325f009282d0b2048a2871/READMEFIRST.txt). |
| Duel | `media/boxing.bvh` | Eight-second excerpt of [CMU capture 14_02](https://mocap.cs.cmu.edu/), [BVH conversion by Bruce Hahne](https://github.com/una-dinosauria/cmu-mocap/blob/09a07f54f3bbb58797325f009282d0b2048a2871/READMEFIRST.txt). See details below. |
| Default (Studio) | `audio/meadow.wav`, `audio/pip.wav` | AI-generated ambience and synthetic dialogue made with Sound for the Pip example. These cues are supplied for that example only. Replace them when making a new film. |

To the extent the project author holds rights in the example character sheets and Fern model, the author permits their use, modification and distribution under the same MIT terms. Rowan's original CC0 dedication remains in effect. The audio cues are separate from the MIT grant.

### Boxing motion

The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

[Source BVH](https://github.com/una-dinosauria/cmu-mocap/blob/09a07f54f3bbb58797325f009282d0b2048a2871/data/014/14_02.bvh) SHA256 `ec705327a1442b3e5679bbbfa1aef31c8d845936b63c4c91462227af89cbd7f5`. The example omits the calibration T-pose and retains zero-based frames 1, 3, …, 959 at 60 Hz. CMU permits research and commercial use. The capture retains its source terms, separate from the Studio software license. The duel adapts the CC0 Rowan head with custom materials, facial expressions, hair, clothing and original bodies.

### Paired motion

The paired clips adapt the synchronized high-five in [20_11](https://github.com/una-dinosauria/cmu-mocap/blob/09a07f54f3bbb58797325f009282d0b2048a2871/data/020/20_11.bvh) and [21_11](https://github.com/una-dinosauria/cmu-mocap/blob/09a07f54f3bbb58797325f009282d0b2048a2871/data/021/21_11.bvh) to a parry. Both retain zero-based source frames 84, 86, …, 180 at 60 Hz. The CMU credit and source terms above apply to both excerpts.

### Scan profiles

Facial contours adapted from **HSRD-100: 100 High-Quality 3D Human Scans Dataset**, Digital Reality Lab (2025), [source revision](https://huggingface.co/datasets/digitalrealitylab/HSRD-100/tree/30afa4d7d40a2096bd9394c1d62a27002928a381), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Rin uses HSR0042-Body-003 and Vale uses HSR0040-Body-004. The LOD0 surfaces were cropped to the face, aligned, resampled into normalized depth grids and quantized. These two profiles retain CC BY 4.0 separately from the code. The fictional characters combine those contours with a modified Rowan rig. No source photos, full-body scans or scan textures are bundled.

Retain the creator, dataset link, license and modification notice when redistributing these adaptations. A suitable film credit follows.

> Facial contours adapted from [HSRD-100](https://huggingface.co/datasets/digitalrealitylab/HSRD-100) by Digital Reality Lab (2025), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Motion data from mocap.cs.cmu.edu, funded by NSF EIA-0196217. BVH conversion by Bruce Hahne.

## External software and models

Third-party software and downloaded models retain their own licenses. Dependency versions are recorded in each package's lockfile. Optional workflows may use [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker), [TripoSR ONNX weights](https://huggingface.co/fernandotonon/QtMeshEditor-triposr-onnx), Blender or FFmpeg. The repository does not include those weights or application binaries. Check the applicable notices when redistributing dependencies, weights or media.
