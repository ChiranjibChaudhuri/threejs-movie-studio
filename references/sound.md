# Dialogue, performance and sound

## Choose the material

Start with the language, pronouns, pronunciations, emotional beats and the user's sound brief. Keep intentional silence. Use an installed audio/voice generation skill or tool (such as a local Sound skill) when available for new speech, effects, ambience and original instrumental music. Follow that skill's instructions for voice selection, generation, saving and review. Check the host's available tools. An installation in one coding agent does not give another agent access to it.

Keep each speaker's dry take separate. Use an established voice when provided. For an open role, audition eligible voices, match the role, and store the chosen voice reference with the private cast record. Ask before saving a new voice. Produce ambience, effects and score on separate tracks from speech. Keep original recordings and continuation data private and outside the film distribution.

When Sound is unavailable, continue with authorized supplied recordings and existing cues. Omit unavailable generated audio and explain the missing integration if requested. Do not synthesize a replacement in JS, Python, FFmpeg or MIDI. Do not source protected recordings from the web. Add user-provided or authorized local music only to the extent requested. Honor explicit provider directions within the host's capabilities.

## Spot the cut

Record one cue per take or stem. The sample speech is an English Sound performance for Pip, with a separate Sound meadow recording and no score. The prepared files are examples for this film only.

```json
{
  "audio": [
    {"file":"audio/wind.wav","gainDb":-14,"bed":true},
    {"file":"audio/line.wav","shot":"S01-020","frame":6,"frames":55,"gainDb":-2}
  ],
  "captions": [
    {"shot":"S01-020","frame":8,"frames":48,"text":"Ready?"}
  ]
}
```

Merge these fields into `film.json` using real filenames and durations. Each cue starts at an integer frame from its anchor shot, or the film start if omitted. Cue length is a frame count, and may cross a cut. Audio without a length runs until the file or film ends. A short file leaves silence. Captions need a positive frame count. Keep filenames flat in `audio/` using ASCII letters, digits, spaces, dot, hyphen and underscore. Use WAV, FLAC, MP3, OGG or M4A. For a silent cut use empty arrays and clear any speech poses.

Set `"bed":true` for ambience or another continuous stem. Check and render warn when the file falls short of its cue. Adjust the edit or obtain the missing material if necessary. No automatic looping or extension is applied.

## Animate speech

1. Verify the actual words and delivery. Measure the edited dry line and its leading silence. Use the exact trimmed file when obtaining mouth cues. Leave space for breaths and reactions. Extend shots or edit pauses when the reading needs more room.
2. For a short line, listen and mark vowel peaks and consonant closures in frames. For many lines, use an available local aligner or Rhubarb on dry WAV, e.g. `rhubarb -f json -o cues.json audio/line.wav`. Verify its language support and manually fix names and timing. Keep alignment data and any mapping in shared source or a local media file. Never infer precise phonemes from amplitude alone.
3. Map mouth cues to that character's controls. Start with rest, closed lips for M/B/P, upper teeth to lower lip for F/V, rounded O/U, spread E and an open jaw for A. Interpolate across one or two frames, protect full closures, anticipate stressed vowels slightly and release into silence. Keep emotion independent from speech. Look at `src/shared/pip.js` for a hand-keyed opening, rounding and smile curve. Replace the sample line and its time origin for the new dialogue.
4. For a cue starting within one shot, sample at `(frame - cue.frame) / fps`. For cuts through a line, give each angle the same source performance with explicit offsets. For a morph rig, verify `morphTargetDictionary`, zero inactive weights and apply the face pass after body animation. Inspect consonants muted and then listen in sync.

### Dialogue timing, previs visemes and spotting

Use `src/shared/dialogue.js` to budget lines, coordinate two- or multi-character conversations and generate wrapped captions before final voice recording:

- `estimateSpeechDuration(text, { wpm, delivery, fps })` — computes words, punctuation pauses and delivery-adjusted seconds/frames.
- `textToVisemes(text, { start, duration, delivery })` — deterministic grapheme-to-Preston-Blair (`A`–`H`, `X`) cues for previs/blocking only. For final spoken films, replace `line.cues` with real Rhubarb alignments from the dry WAV.
- `dialogueScene({ cast, lines, fps })` — builds `faceTrack()`-compatible `actorPerformance()` configs with breath leads, listener reaction delays, gaze shifts, blink spacing and `emphasis(time)`.
- `dialogueToCaptions(lines, fps, { maxChars, minFrames, speakerPrefix })` — wraps lines to at most two lines for `film.json`.
- Running `npm run script:check` or `npm run script:init` writes `out/sound-spot.json` and `out/dialogue-sheet.json` with J-cut/L-cut bridges, durations and cast word counts.

### Reuse an alignment

For a morph rig use [the face track](performance.md#speech-and-expression). It accepts the same timed cues and reserves mouth movement for the recording while keeping the upper face active. Use the following lower-level sampler for a custom rig.

For a longer performance the starter includes `src/shared/visemes.js`. It accepts ordered, non-overlapping cues in seconds and blends toward the next shape near each boundary. It does not extract phonemes. Put the prepared cue data in `media/` and sample it from the stage.

```js
import { visemes } from '../shared/visemes.js';

// During async stage construction
const response = await fetch('/media/line.json');
if (!response.ok) throw Error('Missing mouth timing');
const { mouthCues } = await response.json();
const sample = visemes(mouthCues);

// In draw, with a line starting at frame 6 of this shot
const [open, round, spread, bite, tongue] = sample((frame - 6) / fps);
```

Apply the returned values to the rig's relevant joints or morph targets. The default mapping accepts A through H plus X for rest. Override the map for custom shapes. A single cue looks like `{"start":0.15,"end":0.24,"value":"D"}`.

## Mix

Anchor impacts to the visible contact. Carry selected ambience across cuts. Favor dialogue clarity with gain rides or prepared ducked stems. Do room matching, fades and complex automation on copies of the source stems before import. The starter delays, trims, sums and limits at 48 kHz stereo. Each cue in `film.json` also supports optional `fadeIn`/`fadeOut` (seconds), `pan` (`-1` to `1`), `role` (`"dialogue"`, `"sfx"`, `"music"`, `"ambience"`) and `duckDb` (`-40` to `0` on `"bed": true` cues to sidechain-duck beds under dialogue). Pass `--loudnorm` to `npm run render` or set top-level `"audioMaster": {"lufs":-16,"truePeak":-1.5}` for loudness normalization. For physics-driven scenes, call `foleyCues(track.events, { fps })` from `src/shared/physics.js` to convert simulated collisions (with impact `speed` and midpoint `position`) into frame-accurate foley timings. Check peaks, loudness, both channels, clipping, audio delay and the last syllable. Deliver editable cues, an optional sidecar SRT and the mixed master as requested.
