import * as T from 'three';
import { seeded } from './motion.js';

// Reusable smooth-shaded heightfield terrain with analytic height & normal sampling.
export function heightField({
  width = 40,
  depth = 40,
  segX = 96,
  segZ = 96,
  heightFn = (x, z) => Math.sin(x * 0.2) * Math.cos(z * 0.2) * 0.8,
  colorFn,
  material,
} = {}) {
  if (!(width > 0) || !(depth > 0) || !Number.isInteger(segX) || !Number.isInteger(segZ))
    throw Error('heightField requires positive dimensions and integer segments');
  const geometry = new T.PlaneGeometry(width, depth, segX, segZ);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position;
  const colors = colorFn ? new Float32Array(pos.count * 3) : null;
  const tmpColor = new T.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    const y = heightFn(x, z);
    pos.setY(i, y);
    if (colors) {
      tmpColor.set(colorFn(x, y, z));
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
  }
  if (colors) geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const mat =
    material ??
    new T.MeshStandardMaterial({
      color: colors ? 0xffffff : 0x5c734e,
      vertexColors: !!colors,
      roughness: 0.92,
      metalness: 0,
    });
  const mesh = new T.Mesh(geometry, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';

  const sampleNormal = (x, z, out = new T.Vector3()) => {
    const eps = Math.min(width / segX, depth / segZ) * 0.5;
    const hL = heightFn(x - eps, z);
    const hR = heightFn(x + eps, z);
    const hD = heightFn(x, z - eps);
    const hU = heightFn(x, z + eps);
    return out.set(hL - hR, 2 * eps, hD - hU).normalize();
  };

  return { mesh, sampleHeight: heightFn, sampleNormal };
}

// Deterministic seeded InstancedMesh scatter constrained by altitude and slope bands.
export function scatterOnTerrain({
  geometry,
  material,
  count = 200,
  seed = 1,
  area = [20, 20],
  origin = [0, 0],
  heightFn = () => 0,
  normalFn,
  minSlope = 0,
  maxSlope = 0.7,
  minHeight = -Infinity,
  maxHeight = Infinity,
  scaleRange = [0.75, 1.25],
  alignNormal = 0.35,
  maxAttempts = 12,
} = {}) {
  if (!geometry || !material) throw Error('scatterOnTerrain requires geometry and material');
  if (!Number.isInteger(count) || count < 1) throw Error('scatterOnTerrain count must be >= 1');
  const random = seeded(seed);
  const up = new T.Vector3(0, 1, 0);
  const nrm = new T.Vector3();
  const tilt = new T.Quaternion();
  const yawQ = new T.Quaternion();
  const pos = new T.Vector3();
  const scale = new T.Vector3();
  const mat4 = new T.Matrix4();
  const matrices = [];

  for (let i = 0; i < count; i++) {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const x = origin[0] + (random() - 0.5) * area[0];
      const z = origin[1] + (random() - 0.5) * area[1];
      const y = heightFn(x, z);
      if (y < minHeight || y > maxHeight) continue;
      if (normalFn) normalFn(x, z, nrm);
      else nrm.set(0, 1, 0);
      const slope = 1 - Math.max(-1, Math.min(1, nrm.y));
      if (slope < minSlope || slope > maxSlope) continue;
      pos.set(x, y, z);
      const s = scaleRange[0] + random() * (scaleRange[1] - scaleRange[0]);
      scale.setScalar(s);
      yawQ.setFromAxisAngle(up, random() * Math.PI * 2);
      if (alignNormal > 0) {
        tilt.setFromUnitVectors(up, nrm);
        tilt.slerp(new T.Quaternion(), 1 - Math.min(1, alignNormal));
        tilt.multiply(yawQ);
      } else {
        tilt.copy(yawQ);
      }
      mat4.compose(pos, tilt, scale);
      matrices.push(mat4.clone());
      break;
    }
  }
  const mesh = new T.InstancedMesh(geometry, material, matrices.length);
  mesh.name = 'scatter';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.instanceMatrix.needsUpdate = true;
  return { mesh, count: matrices.length };
}
