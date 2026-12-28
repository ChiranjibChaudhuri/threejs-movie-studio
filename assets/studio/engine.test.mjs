import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { curve, slerpPose, noise1D, fbm1D } from './src/shared/motion.js';
import { focalToFov, cameraRig } from './src/shared/camera.js';
import { springTrack3D, lookChain, footLock } from './src/shared/kinematics.js';
import { bakeCloth } from './src/shared/cloth.js';
import { clipSequencer } from './src/shared/clips.js';
import { particleField } from './src/shared/particles.js';
import { foleyCues, serializeTrack, deserializeTrack, cachedSimulate } from './src/shared/physics.js';
import { trackShadow } from './src/shared/look.js';
import { createSkinMask } from './src/shared/skin.js';
import { gradeSettings, parseCubeLut, lutTexture } from './src/shared/post.js';
import { timeline } from './src/timeline.js';
import { validateShot } from './src/shared/direction.js';
import { buildAudioGraph, transitionGraph } from './mix.mjs';
import { encoderSpec, selectEncoder } from './gpu.mjs';
import { encodePng, worldPacket, loadGlbForCycles } from './cycles/export.mjs';
import { cascadeShadows } from './src/shared/csm.js';
import { heightField, scatterOnTerrain } from './src/shared/world.js';

test('curve supports catmull, bezier, linear, step, twos and rejects bad keys', () => {
  const keys = [
    [0, 0, 0],
    [1, 10, 2],
    [2, 20, 0],
  ];
  assert.deepEqual(curve(keys, -1, { mode: 'linear' }), [0, 0]);
  assert.deepEqual(curve(keys, 5, { mode: 'linear' }), [20, 0]);
  assert.deepEqual(curve(keys, 0.5, { mode: 'linear' }), [5, 1]);
  assert.deepEqual(curve(keys, 0.9, { mode: 'step' }), [0, 0]);
  const mid = curve(keys, 1, { mode: 'catmull' });
  assert.ok(Math.abs(mid[0] - 10) < 1e-6 && Math.abs(mid[1] - 2) < 1e-6);
  const bez = curve(keys, 0.5, { mode: 'bezier' });
  assert.ok(bez[0] > 0 && bez[0] < 10);
  // twos holds within the same 1/12s bucket
  assert.deepEqual(curve(keys, 0.01, { mode: 'twos', stepFps: 12 }), curve(keys, 0.07, { mode: 'twos', stepFps: 12 }));
  assert.throws(() => curve([[1, 0], [0, 1]], 0.5));
  assert.throws(() => curve(keys, 0.5, { mode: 'nope' }));
});

test('slerpPose, noise1D and fbm1D are deterministic', () => {
  const q0 = new T.Quaternion();
  const q1 = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI / 2);
  const keys = [
    [0, q0],
    [1, q1],
  ];
  const a = slerpPose(keys, 0.5);
  const b = slerpPose(keys, 0.5);
  assert.ok(a.angleTo(b) < 1e-6);
  assert.ok(Math.abs(a.angleTo(q0) - Math.PI / 4) < 1e-5);
  assert.equal(noise1D(1.37, 42), noise1D(1.37, 42));
  assert.ok(Math.abs(fbm1D(2.5, 4, 7)) <= 1);
});

test('focalToFov and cameraRig compute accurate FOV, focus and deterministic handheld shake', () => {
  const fov50 = focalToFov(50, 16 / 9);
  assert.ok(fov50 > 20 && fov50 < 25);
  assert.throws(() => focalToFov(0, 16 / 9));
  const cam = new T.PerspectiveCamera(40, 16 / 9, 0.1, 100);
  const hero = new T.Object3D();
  hero.position.set(0, 1.5, -4);
  const pose = cameraRig(cam, {
    position: [[0, 0, 1.5, 0], [1, 1, 1.5, 0]],
    target: { object: hero },
    focal: [[0, 35], [1, 50]],
    handheld: { amplitude: 0.02, seed: 9 },
  });
  const first = pose({ time: 0.5 });
  const p1 = cam.position.clone();
  assert.ok(first.focus > 3.5 && first.focus < 4.6);
  pose({ time: 0 });
  const second = pose({ time: 0.5 });
  assert.ok(cam.position.distanceTo(p1) < 1e-6);
  assert.ok(Math.abs(second.focus - first.focus) < 1e-6);
});

test('springTrack3D, lookChain and footLock behave deterministically', () => {
  const s = springTrack3D((t) => new T.Vector3(t > 0.1 ? 1 : 0, 0, 0), 1, { hz: 120, frequency: 4 });
  const a = s(0.5),
    b = s(0.5);
  assert.ok(a.distanceTo(b) < 1e-6);
  assert.ok(a.x > 0.5);

  const spine = new T.Group(),
    neck = new T.Group(),
    head = new T.Group();
  spine.add(neck);
  neck.add(head);
  const aim = lookChain([spine, neck, head], { weights: [1, 2, 3], yawLimit: 0.6 });
  const r1 = aim(new T.Vector3(5, 0, 2));
  const r2 = aim(new T.Vector3(5, 0, 2));
  assert.equal(r1.limited, true);
  assert.ok(Math.abs(r1.yaw - r2.yaw) < 1e-6);

  const root = new T.Group(),
    hip = new T.Bone(),
    knee = new T.Bone(),
    ankle = new T.Bone();
  root.add(hip);
  hip.add(knee);
  knee.add(ankle);
  knee.position.y = -0.5;
  ankle.position.y = -0.5;
  const locked = footLock({ hip, knee, ankle }, { target: new T.Vector3(0.1, -2, 0.2), floorY: 0, soleOffset: 0.1, planted: true });
  assert.ok(locked.target.y >= 0.1);
});

test('bakeCloth drops under gravity, keeps pins fixed, respects sphere collider and seeks cleanly', () => {
  const geo = new T.PlaneGeometry(1, 1, 3, 3);
  const cloth = bakeCloth({
    geometry: geo,
    pinned: (i, r) => (r.y > 0.45 ? r.clone() : false),
    colliders: () => [{ type: 'sphere', center: new T.Vector3(0, -0.2, 0.2), radius: 0.3 }],
    seconds: 0.25,
    hz: 60,
    iterations: 3,
  });
  const dst = geo.clone();
  cloth.sample(0.25, dst);
  const pos = dst.attributes.position;
  assert.ok(Math.abs(pos.getY(0) - 0.5) < 1e-5); // top row pinned
  // bottom row displaced by gravity/collider without penetrating the sphere
  const bx = pos.getX(pos.count - 1),
    by = pos.getY(pos.count - 1),
    bz = pos.getZ(pos.count - 1);
  assert.ok(Math.hypot(bx - 0.5, by + 0.5, bz) > 0.01);
  assert.ok(Math.hypot(bx, by + 0.2, bz - 0.2) >= 0.299);
  const snap = pos.array.slice();
  cloth.sample(0, dst);
  cloth.sample(0.25, dst);
  assert.deepEqual(dst.attributes.position.array, snap);
});

test('clipSequencer crossfades and seeks backward without drift', () => {
  const root = new T.Object3D();
  root.name = 'Hero';
  const track = new T.VectorKeyframeTrack('Hero.position', [0, 1], [0, 0, 0, 2, 0, 0]);
  const clip = new T.AnimationClip('Move', 1, [track]);
  const seq = clipSequencer(root, [clip], [{ name: 'Move', start: 0, end: 2, loop: 'repeat', fadeIn: 0.5 }]);
  seq.pose(0.5);
  const x1 = root.position.x;
  assert.ok(Math.abs(x1 - 1) < 1e-5);
  seq.pose(1.25);
  seq.pose(0.5);
  assert.ok(Math.abs(root.position.x - x1) < 1e-5);
  seq.dispose();
});

test('particleField supports presets and deterministic seeks', () => {
  const p = particleField({ preset: 'sparks', count: 20, seed: 12 });
  assert.equal(p.mesh.userData.animated, true);
  p.update(0.7);
  const m1 = new T.Matrix4();
  p.mesh.getMatrixAt(3, m1);
  p.update(2.1);
  p.update(0.7);
  const m2 = new T.Matrix4();
  p.mesh.getMatrixAt(3, m2);
  assert.deepEqual(m1.elements, m2.elements);
  p.dispose();
});

test('foleyCues, track serialization and cachedSimulate work reliably', async () => {
  const cues = foleyCues([
    { time: 0.5, a: 'ball', b: 'floor', speed: 3 },
    { time: 0.51, a: 'floor', b: 'ball', speed: 2 }, // within cooldown
    { time: 1.0, a: 'ball', b: 'floor', speed: 0.05 }, // below minSpeed
  ]);
  assert.equal(cues.length, 1);
  assert.equal(cues[0].frame, 12);
  assert.equal(cues[0].gainDb, 0);

  const dir = mkdtempSync(join(tmpdir(), 'studio-phys-'));
  try {
    const cacheFile = join(dir, 'bake.json');
    const build = ({ R, add }) => {
      add('floor', R.RigidBodyDesc.fixed().setTranslation(0, -0.1, 0), R.ColliderDesc.cuboid(5, 0.1, 5));
      add('ball', R.RigidBodyDesc.dynamic().setTranslation(0, 1, 0), R.ColliderDesc.ball(0.1).setMass(1));
    };
    const t1 = await cachedSimulate(cacheFile, { v: 1 }, { seconds: 0.6, hz: 60 }, build);
    assert.ok(existsSync(cacheFile));
    assert.ok(t1.events.some((e) => e.speed > 0.5));
    const roundTrip = deserializeTrack(JSON.parse(JSON.stringify(serializeTrack(t1))));
    assert.ok(roundTrip.sample('ball', 0.3).position.distanceTo(t1.sample('ball', 0.3).position) < 1e-5);
    const t2 = await cachedSimulate(cacheFile, { v: 1 }, { seconds: 0.6, hz: 60 }, () => {
      throw Error('Should have hit cache');
    });
    assert.equal(t2.events.length, t1.events.length);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('trackShadow, createSkinMask, gradeSettings validate cleanly', () => {
  const light = new T.DirectionalLight();
  light.position.set(10, 10, 5);
  const target = new T.Object3D();
  target.position.set(3, 0, 2);
  trackShadow(light, target, { size: 10, distance: 12 })();
  assert.ok(light.target.position.distanceTo(target.position) < 0.2);

  const mask = createSkinMask({ headY: 1.5, frontZ: 0.05, scale: 0.85 });
  assert.match(mask, /1\.50000/);

  const g = gradeSettings({ exposure: 1.2, bloom: { strength: 0.3 }, ao: { strength: 0.4 }, vignette: 0.2 });
  assert.equal(g.active, true);
  assert.throws(() => gradeSettings({ contrast: 5 }));
  assert.equal(gradeSettings({}).active, false);
});

test('timeline validates transitions, graphics, audio ducking and mix builds filter graph', () => {
  const film = {
    fps: 24,
    width: 640,
    height: 360,
    seed: 1,
    shots: [
      { id: 'S1', stage: 'x', frames: 24, fadeIn: 4, grade: { contrast: 1.1 } },
      { id: 'S2', stage: 'x', frames: 24, transition: { type: 'dissolve', frames: 6 } },
    ],
    graphics: [{ shot: 'S1', frame: 0, frames: 20, type: 'title', text: 'Opening' }],
    audio: [
      { file: 'audio/bed.wav', bed: true, duckDb: -12, fadeIn: 0.2, fadeOut: 0.3, pan: -0.2 },
      { file: 'audio/line.wav', shot: 'S1', frame: 2, frames: 18, role: 'dialogue' },
    ],
    audioMaster: { lufs: -16, truePeak: -1.5 },
  };
  validateShot(film.shots[0]);
  validateShot(film.shots[1]);
  const tl = timeline(film);
  assert.equal(tl.graphics.length, 1);
  const graph = buildAudioGraph({
    tracks: tl.tracks,
    start: 0,
    end: 48,
    fps: 24,
    seconds: 2,
    master: film.audioMaster,
  });
  assert.match(graph.filterComplex, /sidechaincompress/);
  assert.match(graph.filterComplex, /afade=t=in/);
  assert.match(graph.filterComplex, /pan=stereo/);
  assert.match(graph.filterComplex, /loudnorm=I=-16/);

  assert.throws(() => timeline({ ...film, shots: [{ id: 'S1', stage: 'x', frames: 24, transition: { type: 'dissolve', frames: 4 } }] }));
  assert.throws(() => validateShot({ id: 'Bad', fadeIn: 20, fadeOut: 10, frames: 24 }));
});

test('hard cuts and dissolves use one frame clock for picture, captions and sound', () => {
  const film = {
    width: 320, height: 180, seed: 1, fps: 24,
    shots: [
      { id: 'A', stage: 'x', frames: 8 },
      { id: 'B', stage: 'x', frames: 8 },
      { id: 'C', stage: 'x', frames: 8, transition: { type: 'dissolve', frames: 3 } },
    ],
    audio: [{ file: 'audio/line.wav', shot: 'C' }],
    captions: [{ text: 'Hello', shot: 'C', frames: 6 }],
    graphics: [{ text: 'Hello', shot: 'C', frames: 6 }],
  };
  const plan = timeline(film);
  assert.equal(plan.frames, 21);
  assert.deepEqual(plan.cuts.map(({ start }) => start), [0, 8, 13]);
  for (const row of [plan.tracks[0], plan.subs[0], plan.graphics[0]]) assert.equal(row.start, 13);
  const graph = transitionGraph(plan.cuts, film.fps);
  assert.match(graph, /concat=n=2:v=1:a=0,settb=1\/24,setpts=N/);
  assert.match(graph, /xfade=transition=fade:duration=0.125000:offset=0.541667/);
  film.shots[1].transition = { type: 'fadeblack', frames: 6 };
  assert.throws(() => timeline(film), /Overlapping transitions/);
});

test('encoderSpec supports h264, hevc, prores and 10-bit without breaking selectEncoder', () => {
  const cpu = { vendor: 'cpu' };
  assert.equal(selectEncoder('x264', cpu)[1], 'libx264');
  const h10 = encoderSpec('x264', cpu, 640, 360, 24, { codec: 'h264', bitDepth: 10 });
  assert.equal(h10.pixFmt, 'yuv420p10le');
  const hevc = encoderSpec('auto', cpu, 640, 360, 24, { codec: 'hevc', bitDepth: 10 });
  assert.equal(hevc.args[1], 'libx265');
  assert.equal(hevc.pixFmt, 'yuv420p10le');
  const prores = encoderSpec('auto', cpu, 640, 360, 24, { codec: 'prores' });
  assert.equal(prores.ext, '.mov');
  assert.equal(prores.args[1], 'prores_ks');
  assert.throws(() => encoderSpec('nvenc', { vendor: 'nvidia' }, 640, 360, 24, { codec: 'h264', bitDepth: 10 }));
});

test('universal Cycles export handles non-daylight multi-light scenes and readable DataTextures', () => {
  const pixels = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 0, 255]);
  const png = encodePng(2, 2, pixels, 4);
  assert.equal(png.readUInt32BE(0), 0x89504e47);

  const dir = mkdtempSync(join(tmpdir(), 'studio-cyc-'));
  try {
    const scene = new T.Scene();
    scene.background = new T.Color(0x102030);
    const cam = new T.PerspectiveCamera(35, 16 / 9, 0.1, 20);
    cam.position.z = 4;
    const tex = new T.DataTexture(pixels, 2, 2, T.RGBAFormat);
    tex.colorSpace = T.SRGBColorSpace;
    const mesh = new T.Mesh(new T.BoxGeometry(), new T.MeshPhysicalMaterial({ map: tex, clearcoat: 0.4 }));
    const area = new T.RectAreaLight(0xffe0b0, 4, 1, 1);
    area.position.set(1, 2, 2);
    const pt = new T.PointLight(0xffffff, 2);
    pt.position.set(-2, 1, 1);
    scene.add(mesh, area, pt);
    const packet = worldPacket(
      { scene, camera: cam, poseFrame: () => ({ focus: 4 }) },
      { fps: 24 },
      { id: 'Interior', frames: 2 },
      { width: 320, height: 180, temporal: 1, aov: true },
      [0],
      dir,
    );
    assert.equal(packet.version, 2);
    assert.equal(packet.day, null);
    assert.equal(packet.aov, true);
    assert.equal(packet.lights.length, 2);
    assert.ok(packet.records[0].surface.maps?.map?.file);
    assert.ok(existsSync(join(dir, packet.records[0].surface.maps.map.file)));
    assert.ok(existsSync(join(dir, 'world.json')));
    assert.ok(readFileSync(join(dir, 'world.bin')).length > 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('parseCubeLut, lutTexture and atmosphere grade settings validate cleanly', () => {
  const cube = [
    '# identity 2x2x2 LUT',
    'LUT_3D_SIZE 2',
    '0 0 0',
    '1 0 0',
    '0 1 0',
    '1 1 0',
    '0 0 1',
    '1 0 1',
    '0 1 1',
    '1 1 1',
  ].join('\n');
  const parsed = parseCubeLut(cube);
  assert.equal(parsed.size, 2);
  const tex = lutTexture(parsed);
  assert.equal(tex.image.width, 4);
  assert.equal(tex.image.height, 2);
  assert.equal(tex.userData.lutSize, 2);
  assert.throws(() => parseCubeLut('LUT_3D_SIZE 2\n0 0 0'));
  const g = gradeSettings({
    lut: { url: '/media/grade.cube', intensity: 0.7 },
    atmosphere: { density: 0.02, rayStrength: 0.4, sunScreen: [0.5, 0.8] },
  });
  assert.equal(g.needsDepth, true);
  assert.equal(g.active, true);
  assert.throws(() => gradeSettings({ lut: { url: '../bad.cube' } }));
});

test('cascadeShadows, heightField and scatterOnTerrain work deterministically', () => {
  const scene = new T.Scene();
  const cam = new T.PerspectiveCamera(45, 16 / 9, 0.1, 100);
  const csm = cascadeShadows({ scene, camera: cam, cascades: 2, maxFar: 40, mapSize: 512 });
  assert.equal(csm.csm.lights.length, 2);
  csm.update();
  csm.dispose();

  const terrain = heightField({
    width: 10,
    depth: 10,
    segX: 8,
    segZ: 8,
    heightFn: (x, z) => x * 0.2 + z * 0.1,
    colorFn: (x, y) => (y > 0 ? 0x88aa55 : 0x554433),
  });
  assert.ok(Math.abs(terrain.sampleHeight(2, 1) - 0.5) < 1e-6);
  const n = terrain.sampleNormal(0, 0);
  assert.ok(n.y > 0.9 && n.x < 0);

  const opts = {
    geometry: new T.BoxGeometry(0.1, 0.1, 0.1),
    material: new T.MeshStandardMaterial(),
    count: 25,
    seed: 7,
    area: [8, 8],
    heightFn: terrain.sampleHeight,
    normalFn: terrain.sampleNormal,
  };
  const s1 = scatterOnTerrain(opts);
  const s2 = scatterOnTerrain(opts);
  assert.equal(s1.count, s2.count);
  assert.deepEqual(s1.mesh.instanceMatrix.array, s2.mesh.instanceMatrix.array);
});

test('loadGlbForCycles preserves embedded GLB texture bytes for Cycles export', async () => {
  if (!existsSync('media/Fern.glb')) return;
  const gltf = await loadGlbForCycles('media/Fern.glb');
  let foundEncoded = false;
  gltf.scene.traverse((o) => {
    const map = o.material?.map;
    if (map?.userData?.encodedBytes?.length) foundEncoded = true;
  });
  assert.equal(foundEncoded, true);
  const dir = mkdtempSync(join(tmpdir(), 'studio-glb-cyc-'));
  try {
    const cam = new T.PerspectiveCamera(35, 16 / 9, 0.1, 20);
    cam.position.z = 4;
    const packet = worldPacket(
      { scene: gltf.scene, camera: cam, poseFrame: () => ({ focus: 4 }) },
      { fps: 24 },
      { id: 'GlbShot', frames: 1 },
      { width: 320, height: 180, temporal: 1 },
      [0],
      dir,
    );
    const textured = packet.records.find((r) => r.surface.maps?.map?.file);
    assert.ok(textured);
    assert.ok(existsSync(join(dir, textured.surface.maps.map.file)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
