import * as T from 'three';
import { ease, seeded } from './motion.js';

// A linear-space globe with a radial stroma, a limbal ring and a dark pupil.
// The texture stays fixed to the rotating eye. Glints come from the scene lights.
function irisMap(seed, { irisColor = [151, 81, 31], scleraColor = [160, 137, 116], pupilRadius = 0.663 } = {}) {
  const random = seeded(seed),
    N = 768,
    pixels = new Uint8Array(N * N * 4);
  const phases = Array.from({ length: 4 }, () => random() * Math.PI * 2);
  const fibers = Float32Array.from({ length: 2048 }, () => random() - 0.5);
  for (let v = 0; v < N; v++)
    for (let u = 0; u < N; u++) {
      const x = (2 * (u + 0.5)) / N - 1,
        y = (2 * (v + 0.5)) / N - 1;
      const r = Math.hypot(x, y) / 0.645,
        angle = Math.atan2(y, x);
      const a = angle + 0.012 * Math.sin(r * 13 + 4 * angle) + 0.003 * Math.sin(r * 43 + 12 * angle);
      const grain = fibers[Math.floor(2048 * (a / (Math.PI * 2) + 1.5)) % 2048];
      const ray =
        0.12 * Math.sin(91 * a + phases[0]) +
        0.11 * Math.sin(41 * a + phases[1]) +
        0.071 * Math.cos(212 * a + phases[2]) +
        0.56 * grain;
      const k =
        (0.86 + ray + 0.09 * (random() - 0.5) + 0.16 * Math.sin(7 * a + phases[3])) * (1 - 0.4 * y);
      const inner = 1 - ease(r, pupilRadius, pupilRadius + 0.1),
        outer = ease(r, 0.86, 1);
      const light = (1 - outer) * k * 0.62;
      const pupil = ease(r, pupilRadius, pupilRadius + 0.017),
        white = ease(r, 1.016, 1.069);
      const base = [
        (irisColor[0] + 48 * inner) * light + 27,
        (irisColor[1] + 31 * inner) * light + 17,
        (irisColor[2] + 13 * inner) * light + 14,
      ];
      const sclera = 1 - 0.55 * ease(r, 1, 1.44);
      const off = 4 * (u + N * v);
      for (let j = 0; j < 3; j++) {
        const color = T.MathUtils.lerp([9, 7, 9][j], base[j], pupil);
        pixels[off + j] = Math.min(
          255,
          Math.round(T.MathUtils.lerp(color, scleraColor[j] * sclera, white)),
        );
      }
      pixels[off + 3] = 255;
    }
  const map = new T.DataTexture(pixels, N, N);
  map.colorSpace = T.SRGBColorSpace;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// Render just the spherical area between the lids. Rotate the globe's
// local coordinate system underneath it, keeping the opening in head space.
const M = 80;
function globe(radius, map) {
  const geometry = new T.BufferGeometry(),
    rows = 14;
  const p = new T.BufferAttribute(new Float32Array((M + 1) * (rows + 1) * 3), 3);
  const n = p.clone(),
    uv = new T.BufferAttribute(new Float32Array((M + 1) * (rows + 1) * 2), 2);
  const indices = [];
  for (let k = 0; k < rows; k++)
    for (let i = 0; i < M; i++) {
      const id = k * (M + 1) + i;
      indices.push(id, id + M + 1, id + 1, id + 1, id + M + 1, id + M + 2);
    }
  geometry.setIndex(indices);
  geometry.setAttribute('position', p);
  geometry.setAttribute('normal', n);
  geometry.setAttribute('uv', uv);
  const mesh = new T.Mesh(
    geometry,
    new T.MeshPhysicalMaterial({
      map,
      roughness: 0.155,
      clearcoat: 0.31,
      clearcoatRoughness: 0.12,
      ior: 1.37,
      metalness: 0,
    }),
  );
  mesh.name = 'Eyeball';
  mesh.frustumCulled = false;
  const v = new T.Vector3();
  function update(lid) {
    const inv = mesh.quaternion.clone().invert();
    for (let k = 0; k <= rows; k++)
      for (let i = 0; i <= M; i++) {
        const id = k * (M + 1) + i,
          u = k / rows;
        const x = lid.getX(i) * u,
          y = T.MathUtils.lerp(-0.0025, lid.getY(i), u);
        v.set(x, y, Math.sqrt(Math.max(0, radius * radius - x * x - y * y))).applyQuaternion(inv);
        p.setXYZ(id, v.x, v.y, v.z);
        v.normalize();
        n.setXYZ(id, v.x, v.y, v.z);
        uv.setXY(id, 0.5 + 0.5 * v.x, 0.5 + 0.5 * v.y);
      }
    p.needsUpdate = n.needsUpdate = uv.needsUpdate = true;
    geometry.computeBoundingSphere();
  }
  return { mesh, update };
}

// One continuous annulus. The inner ring follows the sphere as the upper
// and lower lids meet. The outside edge returns below the socket surface.
function lidMesh(socket, radius, sign, surface) {
  const rows = [0, 0.026, 0.08, 0.14, 0.31, 0.55, 0.8, 1],
    geo = new T.BufferGeometry();
  const points = new T.BufferAttribute(new Float32Array((M + 1) * rows.length * 3), 3);
  const indices = [],
    colors = [],
    uvs = [];
  for (let j = 0; j < rows.length; j++)
    for (let i = 0; i <= M; i++) {
      const id = i + j * (M + 1);
      if (i < M && j < rows.length - 1)
        indices.push(id, id + M + 1, id + 1, id + 1, id + M + 1, id + M + 2);
      const a = (i * 2 * Math.PI) / M,
        c = Math.cos(a),
        s = Math.sin(a),
        q = rows[j];
      const uv = surface.uv(sign, c, s, q);
      uvs.push(...uv);
      const layer = [0.055, 0.085, 0.19, 0.47, 0.91, 1, 1, 1][j];
      colors.push(layer, layer, layer);
    }
  geo.setIndex(indices);
  geo.setAttribute('position', points);
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  const lids = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({
      map: surface.map,
      vertexColors: true,
      roughness: 0.7,
      side: T.DoubleSide,
    }),
  );
  lids.name = 'Lids';
  lids.frustumCulled = false;
  socket.add(lids);
  return (closed, raise, pitch) => {
    const open = 1 - closed;
    for (let j = 0; j < rows.length; j++)
      for (let i = 0; i <= M; i++) {
        const a = (i * 2 * Math.PI) / M,
          c = Math.cos(a),
          s = Math.sin(a),
          q = rows[j];
        const corner = sign * c * 0.0025 - 0.0015;
        const h = s > 0 ? 0.018 + raise * 0.003 : 0.014;
        const edge = corner - 0.0025 * s * s * closed + h * s * open + pitch * 0.011 * s * s * open;
        const x = c * (0.022 + q * 0.013);
        const y = T.MathUtils.lerp(edge, corner + s * 0.031, q);
        const z =
          Math.sqrt(Math.max(0.00004, radius * radius - x * x - y * y)) +
          0.0007 +
          0.0008 * Math.sin(Math.PI * q) -
          0.012 * ease(q, 0.6, 1);
        points.setXYZ(i + j * (M + 1), x, y, z);
      }
    points.needsUpdate = true;
    geo.computeVertexNormals();
    // Ease the socket's shading back into the surrounding muzzle so the
    // hidden return surface cannot cast a dark ring around the eye.
    const normal = geo.attributes.normal,
      tmp = new T.Vector3(),
      forward = new T.Vector3(sign * 0.135, 0.055, 1).normalize();
    for (let k = 0; k < normal.count; k++) {
      const q = rows[Math.floor(k / (M + 1))];
      tmp
        .fromBufferAttribute(normal, k)
        .lerp(forward, 0.3 + 0.7 * ease(q, 0.09, 0.48))
        .normalize();
      normal.setXYZ(k, tmp.x, tmp.y, tmp.z);
    }
    normal.needsUpdate = true;
    geo.computeBoundingSphere();
    return points;
  };
}

// Positions are head-local, in metres. Input target is a world-space point.
// Limit both versions of the gaze together, then add small binocular vergence.
export function eyeRig(
  head,
  centres,
  {
    radius = 0.029,
    seed = 821,
    surface,
    irisColor,
    scleraColor,
    pupilRadius,
    yawLimit = 0.32,
    pitchLimit = 0.195,
    pitchMin = -0.26,
  } = {},
) {
  if (centres.length !== 2 || centres.some((v) => !v.isVector3) || !(radius > 0))
    throw Error('Two eye centres and a positive radius required');
  if (!surface?.map || !surface?.uv) throw Error('Provide a lid texture and UV mapping');
  const midpoint = centres[0].clone().lerp(centres[1], 0.5);
  const eyes = centres.map((centre, i) => {
    const socket = new T.Group();
    socket.position.copy(centre);
    socket.name = i ? 'EyeL' : 'EyeR';
    const { mesh: eye, update } = globe(
      radius,
      irisMap(seed + i, { irisColor, scleraColor, pupilRadius }),
    );
    socket.add(eye);
    head.add(socket);
    const pose = lidMesh(socket, radius, i ? 1 : -1, surface);
    return { eye, pose, socket, update };
  });
  return ({ target, blink = 0, alert = 0, squint = 0 }) => {
    const local = head.worldToLocal(target.clone());
    const delta = local.clone().sub(midpoint);
    const yaw = T.MathUtils.clamp(Math.atan2(delta.x, Math.max(0.001, delta.z)), -yawLimit, yawLimit);
    const pitch = T.MathUtils.clamp(
      Math.atan2(delta.y, Math.hypot(delta.x, delta.z)),
      pitchMin,
      pitchLimit,
    );
    const convergence = Math.min(
      0.073,
      centres[0].distanceTo(midpoint) / Math.max(0.25, delta.length()),
    );
    for (const [i, { eye, pose, socket, update }] of eyes.entries()) {
      const turn = yaw + (i ? -1 : 1) * convergence;
      eye.rotation.set(-pitch, turn, 0, 'YXZ');
      const shut = T.MathUtils.clamp(blink + (1 - blink) * squint, 0, 1);
      eye.visible = shut < 0.998;
      update(pose(shut, alert, pitch));
      socket.userData.gaze = [turn, pitch];
    }
  };
}
