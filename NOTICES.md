# Three.js Movie Studio notices

The [MIT License](LICENSE) covers the Studio's original software, skill instructions, documentation and starter code. Keep the copyright and permission notice with copies or substantial portions of that software. The Studio license does not set the license for your own screenplay, new assets or rendered movie.

## Sample media

Paths below are relative to a generated project. In the repository, look inside the named starter under `assets/`. Only the files bundled with your starter apply.

| Starter | Files | Origin and use |
| --- | --- | --- |
| Portrait and Duel | `media/rowan.glb` | Released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The original source, hash and asset credits are in `reference/Avatar-license.md`. |
| Portrait | `reference/Rowan.png` | AI-generated acting sheet based on renders of the CC0 Rowan model. |
| Performer and Dispatch | `reference/Fern.png`, `reference/Fern-rear.png`, `media/Fern.glb` | AI-generated character views and the rigged model built from them. The prompts and fitting data accompany the views. |
| Duel | `media/boxing.bvh` | Eight-second excerpt of [CMU capture 14_02](https://mocap.cs.cmu.edu/), [BVH conversion by Bruce Hahne](https://github.com/una-dinosauria/cmu-mocap/blob/09a07f54f3bbb58797325f009282d0b2048a2871/READMEFIRST.txt). See details below. |
| Default (Studio) | `audio/meadow.wav`, `audio/pip.wav` | AI-generated ambience and synthetic dialogue made with Sound for the Pip example. These cues are supplied for that example only. Replace them when making a new film. |

To the extent the project author holds rights in the example character sheets and Fern model, the author permits their use, modification and distribution under the same MIT terms. Rowan's original CC0 dedication remains in effect. The audio cues are separate from the MIT grant.

### Boxing motion

The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

[Source BVH](https://github.com/una-dinosauria/cmu-mocap/blob/09a07f54f3bbb58797325f009282d0b2048a2871/data/014/14_02.bvh) SHA256 `ec705327a1442b3e5679bbbfa1aef31c8d845936b63c4c91462227af89cbd7f5`. The example omits the calibration T-pose and retains zero-based frames 1, 3, …, 959 at 60 Hz. CMU permits research and commercial use. The capture retains its source terms, separate from the Studio software license. The duel adapts the CC0 Rowan head with custom materials, facial expressions, hair, clothing and original bodies.

## External software and models

Third-party software and downloaded models retain their own licenses. Dependency versions are recorded in each package's lockfile. Optional workflows may use [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker), [TripoSR ONNX weights](https://huggingface.co/fernandotonon/QtMeshEditor-triposr-onnx), Blender or FFmpeg. The repository does not include those weights or application binaries. Check the applicable notices when redistributing dependencies, weights or media.
