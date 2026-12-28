import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';

import {
  estimateSpeechDuration,
  textToVisemes,
  dialogueToCaptions,
  dialogueScene,
} from './src/shared/dialogue.js';
import { visemes } from './src/shared/visemes.js';
import { faceTrack, expressions } from './src/shared/performance.js';
import {
  blockingTrack,
  actionSequence,
  formation,
  checkLineOfAction,
  checkBlocking,
} from './src/shared/choreography.js';
import { plantedMotion } from './src/shared/planted-motion.js';
import {
  SHOT_SIZES,
  frameShot,
  coveragePair,
  dollyZoomFocal,
  cameraProject,
  cameraRig,
} from './src/shared/camera.js';
import { compileScript, scaffoldFilm } from './scripter.mjs';
import { timeline } from './src/timeline.js';

const near = (a, b, eps = 1e-5) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('estimateSpeechDuration accounts for words, pauses and delivery rates', () => {
  const normal = estimateSpeechDuration('Wait, stop right there! Are you sure?');
  const urgent = estimateSpeechDuration('Wait, stop right there! Are you sure?', { delivery: 'urgent' });
  const slow = estimateSpeechDuration('Wait, stop right there! Are you sure?', { delivery: 'slow' });
  assert.equal(normal.words, 7);
  assert.ok(urgent.seconds < normal.seconds);
  assert.ok(slow.seconds > normal.seconds);
  assert.equal(normal.frames, Math.ceil(normal.seconds * 24));
  assert.equal(estimateSpeechDuration('   ').words, 0);
  assert.equal(estimateSpeechDuration('   ').seconds, 0);
  assert.throws(() => estimateSpeechDuration(123));
  assert.throws(() => estimateSpeechDuration('hi', { wpm: 0 }));
  assert.throws(() => estimateSpeechDuration('hi', { fps: -24 }));
});

test('textToVisemes produces valid ordered Preston-Blair cues compatible with visemes() and faceTrack()', () => {
  const cues = textToVisemes('Mama, please wait by the door.', { start: 0.5, duration: 2.0 });
  assert.ok(cues.length >= 6);
  near(cues[0].start, 0.5);
  near(cues.at(-1).end, 2.5);
  assert.ok(cues.some((c) => c.value === 'A'), 'expected bilabial A closure for m/p/b');
  for (let i = 0; i < cues.length; i++) {
    assert.ok(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'X'].includes(cues[i].value));
    assert.ok(cues[i].end > cues[i].start);
    if (i) assert.ok(cues[i].start >= cues[i - 1].end);
  }
  const sampleMouth = visemes(cues);
  assert.equal(sampleMouth(1.0).length, 5);
  const sampleFace = faceTrack({
    beats: [{ at: 0, mood: 'determination' }],
    speech: { cues, mode: 'components' },
  });
  const s = sampleFace(0.8);
  assert.ok(s.weights.eyeBlinkLeft >= 0 && s.weights.eyeBlinkLeft <= 1);
  assert.deepEqual(textToVisemes('   '), []);
});

test('dialogueToCaptions wraps to two lines within maxChars and enforces minFrames', () => {
  const caps = dialogueToCaptions(
    [
      { start: 0.0, duration: 0.2, text: 'Go.', actor: 'A', speakerName: 'Aria' },
      {
        start: 1.0,
        end: 3.5,
        text: 'We have to cross the ridge before the storm closes the pass tonight.',
        actor: 'B',
        speakerName: 'Bram',
        offscreen: true,
        shot: 'S2',
      },
    ],
    24,
    { maxChars: 42, minFrames: 18 },
  );
  assert.equal(caps[0].frames, 18);
  assert.equal(caps[0].text, 'Go.');
  assert.equal(caps[1].shot, 'S2');
  assert.equal(caps[1].speaker, 'B');
  assert.ok(caps[1].text.startsWith('Bram: '));
  const lines = caps[1].text.split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines.every((l) => l.length <= 42));
});

test('dialogueScene coordinates speaker breath, listener reaction, blinks and deterministic seeking', () => {
  const scene = dialogueScene({
    cast: [
      { id: 'A', name: 'Aria', baseMood: 'neutral' },
      { id: 'B', name: 'Bram', baseMood: 'skepticism' },
    ],
    lines: [
      {
        actor: 'A',
        to: 'B',
        start: 1.0,
        duration: 1.5,
        text: 'Did you hear that echo?',
        mood: 'concern',
        listenerMood: 'awe',
      },
      {
        actor: 'B',
        to: 'A',
        start: 2.9,
        duration: 1.2,
        text: 'Probably just wind.',
        mood: 'skepticism',
      },
    ],
    fps: 24,
    reactionDelay: 0.25,
    breathLead: 0.2,
  });

  assert.equal(scene.activeSpeaker(0.85).phase, 'breath');
  assert.equal(scene.activeSpeaker(1.2).phase, 'speaking');
  assert.equal(scene.activeSpeaker(1.2).speaker, 'A');
  assert.equal(scene.activeSpeaker(2.6).phase, 'reaction');
  assert.equal(scene.activeSpeaker(0.1).phase, 'silence');

  const perfA = scene.actorPerformance('A', { gazeMap: { B: [0.3, 0] } });
  const perfB = scene.actorPerformance('B', { gazeMap: { A: [-0.3, 0] } });
  const ftA = faceTrack(perfA);
  const ftB = faceTrack(perfB);

  const snapA = ftA(1.4);
  ftA(3.5);
  assert.deepEqual(ftA(1.4), snapA);
  assert.ok(ftB(1.5).gaze[0] < 0, 'listener B should turn gaze toward A');

  for (let i = 1; i < perfA.blinks.length; i++)
    assert.ok(perfA.blinks[i] - perfA.blinks[i - 1] >= 0.55);

  assert.equal(perfA.emphasis(1.5).speaking, true);
  assert.equal(perfB.emphasis(1.5).listening, true);
  assert.equal(perfA.emphasis(0.85).breathInhale, true);
  assert.equal(scene.audioStubs().length, 2);
  assert.equal(scene.captions().length, 2);
});

test('new performance expressions stay bounded in [0, 1]', () => {
  for (const mood of ['determination', 'skepticism', 'awe']) {
    assert.ok(Object.hasOwn(expressions, mood));
    const values = Object.values(faceTrack({ beats: [{ at: 0, mood }] })(0).weights);
    assert.ok(values.length > 0 && values.every((v) => v >= 0 && v <= 1));
  }
});

test('blockingTrack seeks deterministically and emits plantedMotion-compatible footContacts', () => {
  const track = blockingTrack([
    { at: 0, to: [0, 0, 0], hold: 0.4 },
    { at: 2.0, to: [0, 0, 2.4], ease: 'smooth' },
    { at: 3.0, to: [1.0, 0, 2.4], face: [0, 0, 0] },
  ]);
  const s1 = track.sample(1.2);
  track.sample(2.8);
  const s2 = track.sample(1.2);
  assert.ok(s1.position.distanceTo(s2.position) < 1e-6);
  assert.equal(s1.moving, true);
  assert.ok(s1.speed > 0);

  const contacts = track.footContacts(3.0, { fps: 24 });
  assert.ok(contacts.left.length > 0 && contacts.right.length > 0);

  const root = new T.Group();
  const makeLeg = (x) => {
    const hip = new T.Group();
    const knee = new T.Group();
    const ankle = new T.Group();
    hip.position.set(x, 0.9, 0);
    knee.position.set(0, -0.45, 0);
    ankle.position.set(0, -0.45, 0);
    hip.add(knee);
    knee.add(ankle);
    root.add(hip);
    return { hip, knee, ankle };
  };
  const l = makeLeg(-0.1);
  const r = makeLeg(0.1);
  const pm = plantedMotion(
    (t) => root.position.copy(track.sample(t).position),
    [
      { ...l, contacts: contacts.left },
      { ...r, contacts: contacts.right },
    ],
  );
  const res = pm.pose(1.0);
  assert.equal(res.length, 2);
});

test('actionSequence covers all 5 phases, hitstop, contactTimes and reactionTrack', () => {
  const seq = actionSequence([
    {
      id: 'strike',
      at: 1.0,
      anticipation: 0.2,
      drive: 0.1,
      hold: 0.05,
      hitstop: 0.06,
      followThrough: 0.2,
      recovery: 0.2,
      actor: 'A',
      target: 'B',
      intensity: 1,
    },
  ]);
  assert.equal(seq.sample(0.5).phase, 'idle');
  assert.equal(seq.sample(1.1).phase, 'anticipation');
  assert.ok(seq.sample(1.1).signedCharge < 0);
  assert.equal(seq.sample(1.25).phase, 'drive');
  const apex = seq.sample(1.32);
  assert.equal(apex.phase, 'apex');
  assert.equal(apex.hitstop, true);
  assert.ok(apex.signedCharge > 0);
  assert.equal(seq.sample(1.45).phase, 'followThrough');
  assert.equal(seq.sample(1.7).phase, 'recovery');
  assert.equal(seq.sample(2.0).phase, 'idle');

  const hits = seq.contactTimes();
  assert.equal(hits.length, 1);
  near(hits[0].time, 1.3);

  const react = seq.reactionTrack('B', { lag: 0.04, duration: 0.4 });
  assert.equal(react(1.2).active, false);
  assert.equal(react(1.4).active, true);
  assert.ok(react(1.4).envelope > 0);
});

test('formation, checkLineOfAction and checkBlocking work deterministically', () => {
  for (const layout of ['line', 'arc', 'v', 'cluster', 'staggered']) {
    const f1 = formation(5, { layout, seed: 42, jitter: 0.1 });
    const f2 = formation(5, { layout, seed: 42, jitter: 0.1 });
    assert.equal(f1.length, 5);
    assert.deepEqual(f1[0].position.toArray(), f2[0].position.toArray());
  }

  const side1 = checkLineOfAction([0, 1.6, 4], [-1, 0, 0], [1, 0, 0]);
  const side2 = checkLineOfAction([0, 1.6, -4], [-1, 0, 0], [1, 0, 0]);
  assert.equal(side1.side, -side2.side);
  assert.equal(side1.crossed(side2), true);
  assert.deepEqual(side1.screenOrder, ['A', 'B']);
  assert.deepEqual(side2.screenOrder, ['B', 'A']);

  const crowd = checkBlocking(
    { A: () => [0, 0, 0], B: () => [0.2, 0, 0] },
    [0, 1],
    { minSeparation: 0.45 },
  );
  assert.equal(crowd.length, 2);
  assert.ok(crowd[0].distance < 0.25);
});

test('frameShot, coveragePair, dollyZoomFocal, cameraProject and impulses behave cleanly', () => {
  assert.ok(SHOT_SIZES.ECU && SHOT_SIZES.EWS);
  const sizes = ['ECU', 'CU', 'MCU', 'MS', 'WS'];
  const dists = sizes.map((size) => frameShot({ subject: [0, 0, 0], size, focal: 50 }).distance);
  for (let i = 1; i < dists.length; i++) assert.ok(dists[i] > dists[i - 1]);

  const left = frameShot({ subject: [0, 0, 0], size: 'MCU', side: 'left' });
  const right = frameShot({ subject: [0, 0, 0], size: 'MCU', side: 'right' });
  assert.ok(left.target.x !== right.target.x);

  const a = { position: [-1.2, 0, 0] };
  const b = { position: [1.2, 0, 0] };
  const pair = coveragePair(a, b, { cameraSide: 1, ots: true });
  for (const shot of [pair.master, pair.shotA, pair.shotB]) {
    const check = checkLineOfAction(shot.position, a.position, b.position);
    assert.equal(check.side, pair.lineSide);
  }
  const pairNeg = coveragePair(a, b, { cameraSide: -1, ots: false });
  for (const shot of [pairNeg.master, pairNeg.shotA, pairNeg.shotB]) {
    assert.equal(checkLineOfAction(shot.position, a.position, b.position).side, -1);
  }

  near(dollyZoomFocal(2, 1, 16 / 9) * 2, dollyZoomFocal(4, 1, 16 / 9));

  const cam = new T.PerspectiveCamera(45, 16 / 9, 0.1, 100);
  cam.position.set(0, 1.5, 5);
  cam.lookAt(0, 1.5, 0);
  const proj = cameraProject(cam, [0, 1.5, 0]);
  near(proj.x, 0.5);
  near(proj.y, 0.5);
  assert.equal(proj.inFrame, true);

  const pose = cameraRig(cam, {
    position: [0, 1.5, 5],
    target: [0, 1.5, 0],
    impulses: [{ at: 1.0, strength: 0.2, seed: 3 }],
  });
  pose({ time: 0.5 });
  const calmQ = cam.quaternion.clone();
  pose({ time: 1.08 });
  const hitQ1 = cam.quaternion.clone();
  assert.ok(calmQ.angleTo(hitQ1) > 1e-4);
  pose({ time: 0.2 });
  pose({ time: 1.08 });
  assert.ok(hitQ1.angleTo(cam.quaternion) < 1e-6);
});

test('scripter scaffoldFilm, extended 5.4 diagnostics, soundSpot, dialogueSheet and fountain', () => {
  const script = {
    title: 'Harbor Signal',
    premise: 'Two keepers argue before the foghorn cuts out.',
    fps: 24,
    width: 1280,
    height: 720,
    locks: ['Blue raincoat stays dry'],
    assumptions: ['Previs timing only'],
    cast: [
      { id: 'A', name: 'Mara', look: 'Blue coat', intent: 'Keep the light lit.' },
      { id: 'B', name: 'Oren', look: 'Grey sweater', intent: 'Call off the boat.' },
    ],
    shots: [
      {
        id: 'S1',
        scene: 'INT. TOWER - NIGHT',
        frames: 48,
        cast: ['A', 'B'],
        screenSides: { A: 'left', B: 'right' },
        beat: 'Mara grips the brass lever.',
        acting: 'She refuses to look back.',
        camera: 'MCU on Mara.',
        in: 'lamp-on',
        out: 'lamp-on',
        events: [
          {
            frame: 30,
            kind: 'dialogue',
            actor: 'A',
            to: 'B',
            mood: 'determination',
            delivery: 'normal',
            cue: 'We are not turning it off tonight.',
          },
        ],
      },
      {
        id: 'S2',
        frames: 60,
        cast: ['A', 'B'],
        screenSides: { A: 'right', B: 'left' },
        beat: 'Oren steps beside her.',
        acting: 'He steadies the rail.',
        camera: 'Reverse OTS.',
        in: 'lamp-on',
        out: 'lamp-off',
        events: [
          { frame: 4, kind: 'dialogue', actor: 'B', to: 'A', cue: 'Then hold fast.' },
          { frame: 36, kind: 'sound', cue: 'Foghorn booms.' },
        ],
      },
    ],
  };

  const film = scaffoldFilm(script);
  assert.equal(film.shots.length, 2);
  assert.equal(film.captions.length, 2);
  const compiled = compileScript(script, film);
  const kinds = compiled.diagnostics.warnings.map((w) => w.kind);
  assert.ok(kinds.includes('dialogue-overflow'));
  assert.ok(kinds.includes('overlap'));
  assert.ok(kinds.includes('axis'));
  assert.ok(compiled.soundSpot.cues.length === 3);
  assert.equal(compiled.dialogueSheet.lines.length, 2);
  assert.match(compiled.fountain, /INT\. TOWER - NIGHT/);
  assert.match(compiled.fountain, /MARA/);

  // Explicit l-cut, overlap and axisChange silence the corresponding warnings.
  const fixed = structuredClone(script);
  fixed.shots[0].events[0].bridge = 'l-cut';
  fixed.shots[1].axisChange = true;
  fixed.shots[1].events[0].overlap = true;
  const clean = compileScript(fixed, film);
  assert.equal(clean.diagnostics.warnings.length, 0);
});

test('timeline validates graphics y position and caption speaker', () => {
  const base = {
    fps: 24,
    width: 640,
    height: 360,
    seed: 1,
    shots: [{ id: 'S1', stage: 'x', frames: 24 }],
  };
  const ok = timeline({
    ...base,
    graphics: [{ shot: 'S1', frame: 0, frames: 12, text: 'Title', y: 0.28 }],
    captions: [{ shot: 'S1', frame: 0, frames: 12, text: 'Hi', speaker: 'A' }],
  });
  assert.equal(ok.graphics[0].y, 0.28);
  assert.equal(ok.subs[0].speaker, 'A');
  assert.throws(() =>
    timeline({ ...base, graphics: [{ shot: 'S1', frame: 0, frames: 12, text: 'Title', y: 1.5 }] }),
  );
  assert.throws(() =>
    timeline({ ...base, captions: [{ shot: 'S1', frame: 0, frames: 12, text: 'Hi', speaker: '  ' }] }),
  );
});
