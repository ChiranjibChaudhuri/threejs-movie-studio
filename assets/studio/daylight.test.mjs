import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as T from 'three';
import { traceLimits } from './src/shared/gpu.js';
import { daylight, sunLight, skyRadiance } from './src/shared/daylight.js';
import { traceWind } from './src/shared/traced-world.js';
import { worldPacket } from './cycles/export.mjs';
test('Sun and irradiance share one normalized direction and exposure range', () => {
  const day = daylight({ elevation: 30, azimuth: 90 });
  const key = sunLight(day),
    vector = key.position.clone().sub(key.target.position).normalize();
  assert.ok(vector.distanceTo(new T.Vector3(...day.sun)) < 1e-6);
  assert.ok(Math.abs(vector.y - 0.5) < 1e-6);
  const lit = skyRadiance(day, day.sun, () => 0),
    dark = skyRadiance(day, [-day.sun[0], day.sun[1], -day.sun[2]], () => 0);
  assert.ok(lit.r > dark.r);
  for (const bad of [
    { wind: -2 },
    { exposure: 0 },
    { power: NaN },
    { elevation: 95 },
    { azimuth: 'no' },
  ])
    assert.throws(() => daylight(bad));
});
test('Large geometry bindings respect adapter and allocation limits', () => {
  for (const [a, b] of [
    [2 ** 27, 2 ** 28],
    [2 ** 30, 2 ** 30],
    [2 ** 28, 2 ** 27],
  ]) {
    const p = traceLimits({ maxStorageBufferBindingSize: a, maxBufferSize: b });
    assert.equal(p.maxStorageBufferBindingSize, Math.min(2 ** 29, a, b));
    assert.ok(p.maxBufferSize <= b);
  }
  assert.deepEqual(traceLimits({}), {});
});
function example() {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(35, 16 / 9, 0.01, 10),
    day = daylight(),
    key = sunLight(day);
  const mesh = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial());
  scene.add(mesh, key, key.target);
  function poseFrame({ time }) {
    mesh.position.x = time;
    camera.position.z = 4;
    return { focus: 4 };
  }
  return { scene, camera, day, key, poseFrame, mesh };
}
test('Wind rewinds on seeks, leaving the base fixed', () => {
  const { scene, mesh, day } = example(),
    g = mesh.geometry;
  mesh.material.userData.bend = 0.1;
  const weights = new Float32Array(g.attributes.position.count).fill(1);
  g.setAttribute('sway', new T.BufferAttribute(weights, 1));
  const rest = g.attributes.position.array.slice();
  const pose = traceWind(scene, day);
  pose(2);
  const a = g.attributes.position.array.slice();
  pose(8);
  assert.notDeepEqual(a, g.attributes.position.array);
  pose(2);
  assert.deepEqual(a, g.attributes.position.array);
  assert.notDeepEqual(rest, a);
});
function capture(stage, shots, read) {
  const path = mkdtempSync(join(tmpdir(), 'studio-take-'));
  try {
    const packet = worldPacket(
      stage,
      { fps: 24 },
      { id: 'Take', frames: 4, offset: 48, lens: { shutter: 180 } },
      { width: 640, height: 360, temporal: 2 },
      shots,
      path,
    );
    return read(packet, readFileSync(join(path, 'world.bin')));
  } finally {
    rmSync(path, { recursive: true, force: true });
  }
}
test('Cycles export retains cut offsets, clamps exposure and streams only pose changes', () => {
  capture(example(), [0, 1, 3], ({ records, poses }, bytes) => {
    assert.equal(records.length, 1);
    assert.equal(poses.length, 6);
    assert.equal(poses[0].time, 2);
    assert.equal(poses.at(-1).time, 51 / 24);
    assert.ok(poses[2].time < 49 / 24 && poses[3].time > 49 / 24);
    for (const p of poses) {
      assert.ok(Math.abs(bytes.readFloatLE(p.transforms[0] + 48) - p.time) < 1e-6);
      assert.equal(p.focus, 4);
    }
  });
});
test('Reject unsupported surface data and animated topology before launch', () => {
  const bad = example();
  bad.mesh.material = new T.ShaderMaterial();
  assert.throws(() => capture(bad, [0], () => {}), /Unsupported/);
  const map = example();
  map.mesh.material.map = new T.Texture();
  assert.throws(() => capture(map, [0], () => {}), /Unsupported/);
  const unstable = example();
  unstable.poseFrame = () => {
    unstable.mesh.geometry.attributes.position.needsUpdate = true;
  };
  assert.throws(() => capture(unstable, [1], () => {}), /Changing mesh/);
});

test('Simultaneous skin and facial morph export uses local positions at each exposure time', () => {
  const stage = example();
  const g = new T.PlaneGeometry(1, 1);
  const base = g.attributes.position;
  g.morphTargetsRelative = true;
  g.morphAttributes.position = [
    new T.Float32BufferAttribute([0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0], 3),
  ];
  g.setAttribute('skinIndex', new T.Uint16BufferAttribute(new Uint16Array(16), 4));
  g.setAttribute(
    'skinWeight',
    new T.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4),
  );
  const bone = new T.Bone();
  const obj = new T.SkinnedMesh(g, new T.MeshStandardMaterial());
  obj.add(bone);
  obj.bind(new T.Skeleton([bone]));
  stage.scene.remove(stage.mesh);
  stage.scene.add(obj);
  stage.poseFrame = ({ time }) => {
    obj.morphTargetInfluences[0] = time * 0.25;
    obj.position.x = 11;
    bone.position.y = time;
  };
  capture(stage, [0, 1], (packet, bytes) => {
    assert.equal(packet.records[0].deformed, true);
    for (const p of packet.poses) {
      const start = p.deformed[0][0];
      assert.equal(bytes.readFloatLE(start), base.getX(0));
      assert.ok(Math.abs(bytes.readFloatLE(start + 4) - base.getY(0) - p.time) < 1e-6);
      assert.ok(Math.abs(bytes.readFloatLE(start + 8) - p.time * 0.25) < 1e-6);
      assert.equal(bytes.readFloatLE(p.transforms[0] + 48), 11);
    }
  });
});

test('Changing instance transforms must be declared and are sampled on every subframe', () => {
  const stage = example(),
    obj = new T.InstancedMesh(stage.mesh.geometry, stage.mesh.material, 2);
  stage.scene.remove(stage.mesh);
  stage.scene.add(obj);
  stage.poseFrame = ({ time }) => {
    obj.setMatrixAt(1, new T.Matrix4().makeTranslation(0, time, 0));
    obj.instanceMatrix.needsUpdate = true;
  };
  assert.throws(() => capture(stage, [1], () => {}), /instance motion/);
  obj.userData.animated = true;
  capture(stage, [1], ({ poses }, bytes) => {
    for (const p of poses)
      assert.ok(Math.abs(bytes.readFloatLE(p.instances[0][0] + 116) - p.time) < 1e-6);
  });
});
