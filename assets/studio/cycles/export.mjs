import * as T from 'three';
import { openSync, closeSync, writeSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { timing } from '../src/timeline.js';

// Load a GLB in Node preserving embedded PNG/JPEG/WebP bytes for Cycles without DOM decoding.
export async function loadGlbForCycles(filePath) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const buf = readFileSync(filePath);
  const bytes = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  if (buf.byteLength < 20 || buf.readUInt32LE(0) !== 0x46546c67)
    throw Error('Not a valid GLB file: ' + filePath);
  const jsonLen = buf.readUInt32LE(12);
  const gltfJson = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binHeader = 20 + jsonLen;
  const binStart = binHeader + 8;
  const loader = new GLTFLoader();
  loader.register(() => ({
    name: 'CYCLES_RAW_IMAGES',
    async loadTexture(textureIndex) {
      const texDef = gltfJson.textures?.[textureIndex];
      const imgDef = gltfJson.images?.[texDef?.source];
      const tex = new T.Texture();
      tex.flipY = false;
      if (imgDef?.bufferView !== undefined) {
        const bv = gltfJson.bufferViews[imgDef.bufferView];
        const start = binStart + (bv.byteOffset ?? 0);
        tex.userData.encodedBytes = new Uint8Array(buf.subarray(start, start + bv.byteLength));
        tex.userData.mimeType = imgDef.mimeType || 'image/png';
      }
      return tex;
    },
  }));
  const gltf = await loader.parseAsync(bytes, '');
  // Unpack any interleaved GLB attributes so Cycles worldPacket can stream them directly.
  gltf.scene.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes) return;
    const g = o.geometry;
    for (const k of ['position', 'normal', 'uv', 'color', 'sway']) {
      const a = g.attributes[k];
      if (!a || !a.isInterleavedBufferAttribute) continue;
      const out = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) {
        for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.getComponent(i, c);
      }
      g.setAttribute(k, new T.BufferAttribute(out, a.itemSize, false));
    }
  });
  return gltf;
}

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tag = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0);
  return Buffer.concat([len, tag, data, crc]);
}

// Zero-dependency PNG encoder for readable in-memory textures (Uint8Array / Uint8ClampedArray).
export function encodePng(width, height, data, channels = 4) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1)
    throw Error('Invalid PNG dimensions');
  if (![1, 3, 4].includes(channels)) throw Error('Unsupported PNG channel count: ' + channels);
  const colorType = channels === 4 ? 6 : channels === 3 ? 2 : 0;
  const rowBytes = width * channels;
  const raw = Buffer.alloc((rowBytes + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (rowBytes + 1)] = 0; // filter none
    const srcOff = y * rowBytes;
    const dstOff = y * (rowBytes + 1) + 1;
    for (let x = 0; x < rowBytes; x++) raw[dstOff + x] = data[srcOff + x] & 255;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = colorType;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const KNOWN_ROLES = [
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
];
const MAP_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap'];

function exportTexture(tex, folder, texCache) {
  if (texCache.has(tex)) return texCache.get(tex);
  if (tex.userData?.encodedBytes?.length) {
    const mime = tex.userData.mimeType || 'image/png';
    const ext = mime.includes('jpeg') || mime.includes('jpg') ? '.jpg' : mime.includes('webp') ? '.webp' : '.png';
    const texDir = join(folder, 'textures');
    mkdirSync(texDir, { recursive: true });
    const file = 'textures/tex-' + texCache.size + ext;
    writeFileSync(join(folder, file), tex.userData.encodedBytes);
    const entry = {
      file,
      colorSpace: tex.colorSpace === T.SRGBColorSpace ? 'sRGB' : 'Non-Color',
      repeat: tex.repeat ? tex.repeat.toArray() : [1, 1],
      offset: tex.offset ? tex.offset.toArray() : [0, 0],
      flipY: !!tex.flipY,
    };
    texCache.set(tex, entry);
    return entry;
  }
  const img = tex.image;
  const data = img?.data;
  const width = img?.width;
  const height = img?.height;
  if (!data || !width || !height || !(data instanceof Uint8Array || data instanceof Uint8ClampedArray))
    return null;
  const channels = Math.round(data.length / (width * height));
  if (![1, 3, 4].includes(channels)) return null;
  const texDir = join(folder, 'textures');
  mkdirSync(texDir, { recursive: true });
  const file = 'textures/tex-' + texCache.size + '.png';
  writeFileSync(join(folder, file), encodePng(width, height, data, channels));
  const entry = {
    file,
    colorSpace: tex.colorSpace === T.SRGBColorSpace ? 'sRGB' : 'Non-Color',
    repeat: tex.repeat ? tex.repeat.toArray() : [1, 1],
    offset: tex.offset ? tex.offset.toArray() : [0, 0],
    flipY: !!tex.flipY,
  };
  texCache.set(tex, entry);
  return entry;
}

// Geometry is stored exactly once. Dynamic instances and rigid objects use
// column-major world transforms. Vertex attributes are linear, little-endian.
function layout(o, folder, texCache) {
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
    g.drawRange.start !== 0 ||
    g.drawRange.count !== Infinity
  )
    throw Error(
      'Unsupported Cycles surface or geometry on ' +
        (o.name || o.uuid) +
        '. Use supported physical surfaces with unpacked geometry.',
    );
  const maps = {};
  for (const [key, val] of Object.entries(m)) {
    if (!val?.isTexture) continue;
    if (!MAP_SLOTS.includes(key))
      throw Error('Unsupported Cycles texture slot ' + key + ' on ' + (o.name || o.uuid));
    const exported = exportTexture(val, folder, texCache);
    if (!exported)
      throw Error('Unsupported unreadable texture ' + key + ' on ' + (o.name || o.uuid));
    maps[key] = exported;
  }
  if (!role && m.onBeforeCompile !== T.Material.prototype.onBeforeCompile)
    throw Error('Unmapped shader on ' + o.name);
  if (role && !KNOWN_ROLES.includes(role)) throw Error('Unknown Cycles material ' + role);
  const attrs = g.attributes;
  for (const k of ['position', 'color', 'sway', 'normal', 'uv'])
    if (
      attrs[k] &&
      (attrs[k].isInterleavedBufferAttribute ||
        attrs[k].normalized ||
        attrs[k].itemSize !== (k === 'sway' ? 1 : k === 'uv' ? 2 : 3) ||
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
    emissive: m.emissive ? m.emissive.toArray() : [0, 0, 0],
    emissiveIntensity: m.emissiveIntensity ?? 0,
    opacity: m.opacity ?? 1,
    transparent: !!m.transparent,
    alphaTest: m.alphaTest ?? 0,
    ior: m.ior ?? 1.45,
    transmission: m.transmission ?? 0,
    clearcoat: m.clearcoat ?? 0,
    clearcoatRoughness: m.clearcoatRoughness ?? 0,
    bend: m.userData.bend ?? 0,
    thin: m.userData.translucency ?? 0,
    flat: m.flatShading ?? false,
    maps: Object.keys(maps).length ? maps : undefined,
  };
}

function serializeLight(o, idx) {
  let type;
  if (o.isDirectionalLight) type = 'SUN';
  else if (o.isRectAreaLight) type = 'AREA';
  else if (o.isPointLight) type = 'POINT';
  else if (o.isSpotLight) type = 'SPOT';
  else return null;
  const info = {
    id: idx,
    name: o.name || type.toLowerCase() + '-' + idx,
    type,
    color: o.color.toArray(),
    intensity: o.intensity,
    matrix: o.matrixWorld.toArray(),
  };
  if (type === 'AREA') {
    info.width = o.width;
    info.height = o.height;
  }
  if (type === 'SPOT') {
    info.angle = o.angle;
    info.penumbra = o.penumbra;
  }
  if (type === 'SUN' && o.target) {
    info.target = o.target.getWorldPosition(new T.Vector3()).toArray();
  }
  return info;
}

export function worldPacket(stage, film, shot, dims, frames, folder) {
  const { scene, camera, day, key, poseFrame } = stage;
  if (!camera?.isPerspectiveCamera || !poseFrame)
    throw Error('Expected a stage with a perspective camera and poseFrame()');
  const meshes = [],
    records = [],
    poses = [],
    stored = new Map(),
    texCache = new Map();
  const ids = [];
  let extraLights = [];
  let ambientColor = null;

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
    const foundLights = [];
    let amb = [0, 0, 0];
    scene.traverseVisible((o) => {
      if (o.isSprite || o.isLine || o.isPoints)
        throw Error('Unsupported Cycles object ' + o.type);
      if (o.isLight) {
        if (o === key && day) return;
        if (o.isAmbientLight || o.isHemisphereLight) {
          const c = o.color.toArray();
          const k = o.intensity ?? 1;
          amb[0] += c[0] * k;
          amb[1] += c[1] * k;
          amb[2] += c[2] * k;
        } else {
          const ser = serializeLight(o, foundLights.length);
          if (ser) foundLights.push(ser);
        }
        return;
      }
      if (o.isMesh) active.push(o);
    });
    if (!active.length) throw Error('Empty Cycles stage');
    if (!ids.length) {
      extraLights = foundLights;
      ambientColor = amb;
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
          surface: layout(o, folder, texCache),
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
      lights: foundLights,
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
          uv: append(a.uv?.array),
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
  const world = {
    background: scene.background?.isColor ? scene.background.toArray() : ambientColor ?? [0.04, 0.05, 0.08],
    hdr: shot.lighting?.hdr ? shot.lighting.hdr.slice(1) : null,
    environmentIntensity: scene.environmentIntensity ?? 0.35,
    environmentYaw: shot.lighting?.yaw ?? 0,
  };
  const packet = {
    version: 2,
    day: day ?? null,
    world,
    lights: extraLights,
    aov: !!dims.aov,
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
