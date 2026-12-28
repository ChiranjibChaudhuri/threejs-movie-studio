import { MathUtils } from 'three';

export function validateFace(profile) {
  const { size, depth, version } = profile ?? {};
  if (
    version !== 1 ||
    !Number.isInteger(size) ||
    size < 5 ||
    size > 513 ||
    !Array.isArray(depth) ||
    depth.length !== size * size ||
    !depth.every((v) => v === null || (Number.isInteger(v) && v >= -16000 && v <= 8000)) ||
    depth.filter((v) => v !== null).length < 0.4 * size * size
  )
    throw Error('Invalid scan profile');
  return profile;
}
export async function loadFace(file) {
  const response = await fetch('/' + file);
  if (!response.ok) throw Error('Cannot load scan profile ' + file);
  return validateFace(await response.json());
}

// Deform only the neutral surface. Rowan's relative ARKit deltas, weights,
// teeth, eyelashes, UVs and topology stay intact. All dimensions in metres.
export function fitFace(geometry, profile, strength = 0.68) {
  const { size, depth } = validateFace(profile);
  if (!Number.isFinite(strength) || strength < 0 || strength > 1)
    throw Error('Invalid face strength');
  if (geometry.morphAttributes.position?.length && !geometry.morphTargetsRelative)
    throw Error('Relative morphs required');
  const p = geometry.attributes.position,
    smooth = MathUtils.smoothstep;
  function sample(u, v) {
    const a = u * (size - 1),
      b = v * (size - 1);
    let sum = 0,
      n = 0;
    for (let y = Math.floor(b) - 1; y <= Math.floor(b) + 2; y++)
      for (let x = Math.floor(a) - 1; x <= Math.floor(a) + 2; x++) {
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const d = depth[y * size + x];
        if (d === null) continue;
        const w = Math.exp(-0.7 * ((a - x) ** 2 + (b - y) ** 2));
        sum += d * w;
        n += w;
      }
    return n > 0.5 ? sum / n / 10000 : null;
  }
  let moved = 0;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      ax = Math.abs(x);
    const mask =
      smooth(z, 0.092, 0.137) *
      (1 - smooth(ax, 0.054, 0.074)) *
      smooth(y, 1.704, 1.73) *
      (1 - smooth(y, 1.84, 1.86));
    if (!mask) continue;
    const lid = smooth(Math.hypot((ax - 0.0316) / 0.021, (y - 1.8324) / 0.012), 1, 1.65);
    const mouth = smooth(Math.hypot(x / 0.029, (y - 1.761) / 0.013), 1, 1.48);
    const d = sample(0.5 + x / 0.0632 / 2.4, 0.4 + (0.55 * (1.8324 - y)) / 0.122);
    if (d === null) continue;
    const delta =
      0.013 * Math.tanh((0.15 + d * 0.0632 - z) / 0.013) * strength * mask * lid * mouth;
    if (!delta) continue;
    p.setXYZ(i, x + delta * x * 5, y, z + delta);
    moved++;
  }
  p.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return moved;
}
