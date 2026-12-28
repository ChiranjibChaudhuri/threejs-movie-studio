# Choreography, blocking and camera coverage

Use this guide to stage human movement, action beats, group formations, spatial continuity and matched camera coverage using `src/shared/choreography.js` and `src/shared/camera.js`.

## Five-phase action grammar

Readable physical action separates energy into five distinct phases rather than moving smoothly from pose A to pose B:

1. **Anticipation** — coil or shift weight away from the strike/move (`signedCharge` goes negative).
2. **Drive** — rapid acceleration into contact (`-intensity → +intensity`).
3. **Apex / hitstop** — brief impact hold (`hold + hitstop`) so the viewer registers the collision clearly before recoil.
4. **Follow-through** — momentum carries torso, arms, hair and cloth past the contact point.
5. **Recovery** — weight returns to a balanced stance ready for the next beat.

```js
import { actionSequence } from '../shared/choreography.js';

const fight = actionSequence([
  {
    id: 'parry',
    at: 1.0,
    anticipation: 0.16,
    drive: 0.1,
    hold: 0.04,
    hitstop: 0.06,
    followThrough: 0.22,
    recovery: 0.24,
    actor: 'Rin',
    target: 'Vale',
    kind: 'block',
  },
]);

const beat = fight.sample(t);        // phase, energy, signedCharge, hitstop
const valeHit = fight.reactionTrack('Vale', { lag: 0.04 })(t);
const impactTimes = fight.contactTimes(); // wire straight to cameraRig impulses or SFX
```

## Spatial blocking and foot contacts

Direct floor marks in world meters with `blockingTrack()` instead of hand-coding ad-hoc `lerp` positions. It tracks arc length, velocity, heading, turn lead, alternating support foot and parabolic foot lift — all seek-deterministically:

```js
import { blockingTrack, checkBlocking, formation } from '../shared/choreography.js';
import { plantedMotion } from '../shared/planted-motion.js';

const walk = blockingTrack([
  { at: 0, to: [-2, 0, 0], hold: 0.5 },
  { at: 3.2, to: [1.5, 0, 1.2], ease: 'smooth', face: 'Vale' },
]);

const contacts = walk.footContacts(3.2, { fps: 24 });
// Feed contacts.left / contacts.right directly into plantedMotion()
```

Use `formation(count, { layout: 'line'|'arc'|'v'|'cluster'|'staggered', seed, jitter })` for deterministic ensemble staging, and run `checkBlocking({ A: trackA.sample, B: trackB.sample }, sampleTimes, { minSeparation: 0.45 })` inside `checks/<stage>.mjs` to catch overlapping actors before rendering.

## 180-degree line of action and coverage

When two actors share a scene, draw an imaginary line between them. Keep every shot in that sequence on the **same side** of the line so screen left/right and eyelines match across cuts. Flip sides only through a continuous camera move, a neutral shot on the axis, or an explicit wide re-establishing shot (`axisChange: true` in `screenplay.json`).

Use `frameShot()` and `coveragePair()` in `src/shared/camera.js` to calculate mathematically matched positions, focal lengths, rule-of-thirds lead room and guaranteed same-side reverse coverage:

```js
import { frameShot, coveragePair, dollyZoomFocal, cameraRig, cameraProject } from '../shared/camera.js';
import { checkLineOfAction } from '../shared/choreography.js';

const cov = coveragePair(
  { position: [-1.2, 0, 0], height: 1.72 },
  { position: [1.2, 0, 0], height: 1.78 },
  { cameraSide: 1, size: 'MCU', focal: 50, masterFocal: 35, ots: true },
);
// cov.master, cov.shotA, cov.shotB all share cov.lineSide === 1
checkLineOfAction(cov.shotA.position, [-1.2, 0, 0], [1.2, 0, 0]);

const hero = frameShot({ subject: [0, 0, 0], size: 'CU', focal: 85, side: 'left' });
const vertigoMm = dollyZoomFocal(distance, 1.4, 16 / 9);
const poseCam = cameraRig(camera, {
  position: cov.shotA.position,
  target: cov.shotA.target,
  focal: cov.shotA.focal,
  impulses: fight.contactTimes().map((c, i) => ({ at: c.time, strength: 0.04, seed: i + 1 })),
});
const screen = cameraProject(camera, headWorldPos);
```

Shot size presets in `SHOT_SIZES`: `ECU` (0.16× height), `CU` (0.30×), `MCU` (0.48×), `MS` (0.72×), `MWS` (0.96×), `WS` (1.35×), `EWS` (2.40×).

## Review checklist for staged scenes

- Inspect both sides of every cut for eyeline direction, screen order and matched motion speed.
- Check contact frames at native size with impacts frozen (`hitstop` / `contactTimes()`): verify the strike connects before recoil, sparks or camera impulse.
- Verify no feet skate during stance holds (`plantedMotion`) and no actors clip (`checkBlocking`).
- Use `cameraRig` impulses sparingly so the cause of the hit stays legible even with multi-sample shutter blur.
