import * as T from 'three';
import { openSync, closeSync, writeSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { timing } from '../src/timeline.js';

// Geometry is stored exactly once. Dynamic instances and rigid objects use
// column-major world transforms. Vertex attributes are linear, little-endian.
function layout(o) {
  const { geometry: g, material: m } = o;
  const role = m?.userData?.role;
  if (
    (o.isInstancedMesh &&
      (o.isSkinnedMesh ||
        o.morphTexture ||
        o.morphTargetInfluences?.length ||
        o.userData.deforming)) ||
    !g?.attributes.position ||
    Array.isArray(m) ||
    !(m?.isMeshStandardMaterial || (m?.isMeshBasicMaterial && role === 'sky')) ||
    Object.values(m).some((v) => v?.isTexture) ||
    m.transparent ||
    m.alphaTest > 0 ||
    g.drawRange.start !== 0 ||
    g.drawRange.count !== Infinity
  )
    throw Error(
      'Unsupported Cycles surface or geometry on ' +
        (o.name || o.uuid) +
        '. Use supported physical surfaces with unpacked geometry.',
    );
  if (!role && m.onBeforeCompile !== T.Material.prototype.onBeforeCompile)
    throw Error('Unmapped shader on ' + o.name);
  if (
    role &&
    ![
      'sky',
      'gear',
      'skin',
      'cloth',
      'bark',
      'petal',
      'leaf',
      'snow',
      'bank',
      'forest',
      'ridge',
      'water',
      'rock',
      'soil',
    ].includes(role)
  )
    throw Error('Unknown Cycles material ' + role);
  const attrs = g.attributes;
  for (const k of ['position', 'color', 'sway', 'normal'])
    if (
      attrs[k] &&
      (attrs[k].isInterleavedBufferAttribute ||
        attrs[k].normalized ||
        attrs[k].itemSize !== (k === 'sway' ? 1 : 3) ||
        attrs[k].count !== attrs.position.count)
    )
      throw Error('Unpack attribute ' + k + ' before export');
  if (
    m.userData.bend &&
    (o.isSkinnedMesh || o.morphTargetInfluences?.length || o.userData.deforming)
  )
    throw Error('Bake the wind into the deforming mesh before export');
  if (m.userData.bend && !attrs.sway) throw Error('Wind deformation requires sway weights');
  return {
    role: role ?? 'gear',
    color: m.color.toArray(),
    rough: m.roughness ?? 1,
    metal: m.metalness ?? 0,
    sheen: m.sheen ?? 0,
    bend: m.userData.bend ?? 0,
    thin: m.userData.translucency ?? 0,
    flat: m.flatShading ?? false,
  };
}
export function worldPacket(stage, film, shot, dims, frames, folder) {
  const { scene, camera, day, key, poseFrame } = stage;
  if (!day || !key?.isDirectionalLight || !camera?.isPerspectiveCamera || !poseFrame)
    throw Error('Expected a daylight stage with a perspective camera');
  const meshes = [],
    records = [],
    poses = [],
    stored = new Map();
  const ids = [];
  function evaluate(frame) {
    const tick = timing(shot, Math.floor(frame), film.fps);
    tick.frame = frame;
    tick.time = ((shot.offset ?? 0) + frame) / film.fps;
    tick.t = frame / film.fps;
    tick.u = frame / Math.max(1, shot.frames - 1);
    const optics = poseFrame(tick);
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    const active = [];
    scene.traverseVisible((o) => {
      if ((o.isLight && o !== key) || o.isSprite || o.isLine || o.isPoints)
        throw Error('Unsupported Cycles object ' + o.type);
      if (o.isMesh) active.push(o);
    });
    if (!active.length) throw Error('Empty Cycles stage');
    if (!ids.length) {
      for (const o of active) {
        const g = o.geometry;
        meshes.push(o);
        ids.push([
          o,
          g,
          g.attributes.position.version,
          g.attributes.position.count,
          o.count,
          o.material,
          o.material.version,
          g.index?.version,
          o.userData.animated ? null : o.instanceMatrix?.version,
        ]);
        records.push({
          id: records.length,
          name: o.name || 'part-' + records.length,
          surface: layout(o),
          deformed: !!(o.isSkinnedMesh || o.morphTargetInfluences?.length || o.userData.deforming),
        });
      }
    }
    if (
      active.length !== ids.length ||
      ids.some(
        ([o, g, version, vertices, count, mat, ver, indices, instances], i) =>
          active[i] !== o ||
          g !== o.geometry ||
          g.attributes.position.count !== vertices ||
          (!records[i].deformed && g.attributes.position.version !== version) ||
          o.count !== count ||
          o.material !== mat ||
          mat.version !== ver ||
          g.index?.version !== indices ||
          (instances != null && o.instanceMatrix.version !== instances),
      )
    )
      throw Error(
        'Changing mesh topology, positions, materials or undeclared instance motion must be baked first',
      );
    if (camera.view?.enabled || camera.filmOffset)
      throw Error('Off-axis camera requires a custom adapter');
    return {
      frame,
      time: tick.time,
      camera: camera.matrixWorld.toArray(),
      fov: camera.getEffectiveFOV(),
      focus: optics?.focus ?? shot.lens?.focus ?? 10,
    };
  }
  evaluate(frames[0]);
  let offset = 0;
  const fd = openSync(join(folder, 'world.bin'), 'w');
  function append(data, Index = Float32Array) {
    if (!data) return;
    const array = data instanceof Index ? data : new Index(data);
    if (Index === Float32Array && !array.every(Number.isFinite))
      throw Error('Non-finite scene data');
    const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
    const start = offset;
    while (offset - start < bytes.length) offset += writeSync(fd, bytes, offset - start);
    return [start, array.length];
  }
  try {
    for (const [i, o] of meshes.entries()) {
      const g = o.geometry,
        { attributes: a } = g;
      if (!stored.has(g))
        stored.set(g, {
          pos: append(a.position.array),
          normal: append(a.normal?.array),
          indices: append(g.index?.array, Uint32Array),
          sway: append(a.sway?.array),
          color: append(a.color?.array),
        });
      const r = records[i];
      r.g = stored.get(g);
      r.vertex = !!o.material.vertexColors;
      r.dynamic = !!(o.isInstancedMesh && o.userData.animated);
      if (o.isInstancedMesh) {
        r.n = o.count;
        r.tint = append(o.instanceColor?.array);
        if (!r.dynamic) r.instances = append(o.instanceMatrix.array);
      }
    }
    for (const frame of frames) {
      for (let n = 0; n < dims.temporal; n++) {
        const time = Math.max(
          0,
          Math.min(
            shot.frames - 1,
            frame + (((n + 0.5) / dims.temporal - 0.5) * (shot.lens?.shutter ?? 0)) / 360,
          ),
        );
        const pose = evaluate(time);
        pose.output = frame;
        pose.sub = n;
        pose.transforms = append(meshes.flatMap((o) => o.matrixWorld.toArray()));
        pose.instances = {};
        for (const [i, o] of meshes.entries())
          if (o.isInstancedMesh && records[i].dynamic)
            pose.instances[i] = append(o.instanceMatrix.array);
        // Preserve morphs and skinning before the coordinate-system change.
        // The local deformed positions and the object transform travel separately.
        pose.deformed = {};
        const v = new T.Vector3();
        for (const [i, o] of meshes.entries()) {
          if (!records[i].deformed) continue;
          const count = o.geometry.attributes.position.count;
          const vertices = new Float32Array(3 * count);
          for (let j = 0; j < count; j++) o.getVertexPosition(j, v).toArray(vertices, j * 3);
          pose.deformed[i] = append(vertices);
        }
        poses.push(pose);
      }
    }
  } finally {
    closeSync(fd);
  }
  const packet = {
    version: 1,
    day,
    ...dims,
    shot: shot.id,
    fps: film.fps,
    lens: shot.lens,
    records,
    poses,
  };
  writeFileSync(join(folder, 'world.json'), JSON.stringify(packet));
  return packet;
}
