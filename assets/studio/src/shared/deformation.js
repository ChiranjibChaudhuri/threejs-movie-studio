import { Vector3, MathUtils } from 'three';

// Sample the deformed surface, including morphs and skinning. Region tests
// use bind-space positions, so the same vertices are tracked on every frame.
// Distances are in world units. Use on a uniformly scaled, indexed mesh.
export function motionProbe(skin, { support, grip, fabric, minEdge = 0.003 }) {
  const { position } = skin.geometry.attributes,
    { index } = skin.geometry;
  const bones = skin.skeleton.bones;
  const previous = bones.map((b) => b.quaternion.clone());
  const rest = [],
    points = [],
    active = [],
    soles = [],
    palm = [],
    fabricIDs = new Set(),
    edges = [];
  for (let i = 0; i < position.count; i++) {
    const p = new Vector3().fromBufferAttribute(position, i);
    if (support(p)) soles.push(i);
    if (grip(p)) palm.push(i);
    if (fabric(p)) fabricIDs.add(i);
    rest.push(p);
    points.push(new Vector3());
  }
  if (!index || !soles.length || !palm.length || !fabricIDs.size)
    throw Error('Missing mesh or measurement region');
  skin.updateWorldMatrix(true, false);
  for (const p of rest) p.applyMatrix4(skin.matrixWorld);
  const used = new Set();
  for (let i = 0; i < index.count; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = index.getX(i + j),
        b = index.getX(i + ((j + 1) % 3));
      if (!fabricIDs.has(a) || !fabricIDs.has(b)) continue;
      const key = Math.min(a, b) * position.count + Math.max(a, b);
      if (used.has(key)) continue;
      used.add(key);
      const length = rest[a].distanceTo(rest[b]);
      if (length > minEdge) edges.push([a, b, length]);
    }
  }
  if (!edges.length) throw Error('No fabric edges to track');
  active.push(...new Set([...soles, ...palm, ...fabricIDs]));
  let last;
  const peak = {
    speedDegSec: 0,
    bone: null,
    speedFrame: null,
    stretch: 1,
    stretchFrame: null,
    soleDrift: 0,
    gripGap: 0,
    penetration: 0,
    gripVertices: palm.length,
    edges: edges.length,
  };
  function sample(frame, time, center, radius, held) {
    if (last !== undefined && time <= last) throw Error('Probe needs forward time');
    skin.skeleton.update();
    for (const i of active) {
      skin.getVertexPosition(i, points[i]).applyMatrix4(skin.matrixWorld);
    }
    for (const i of soles) peak.soleDrift = Math.max(peak.soleDrift, points[i].distanceTo(rest[i]));
    let nearest = Infinity;
    for (const i of palm) nearest = Math.min(nearest, points[i].distanceTo(center) - radius);
    if (held) peak.gripGap = Math.max(peak.gripGap, nearest);
    peak.penetration = Math.max(peak.penetration, -nearest);
    for (const [a, b, d] of edges) {
      const scale = points[a].distanceTo(points[b]) / d;
      if (!Number.isFinite(scale)) throw Error('Nonfinite mesh deformation');
      if (scale > peak.stretch) {
        peak.stretch = scale;
        peak.stretchFrame = frame;
      }
    }
    for (const [i, bone] of bones.entries()) {
      if (last !== undefined) {
        const speed = MathUtils.radToDeg(previous[i].angleTo(bone.quaternion)) / (time - last);
        if (speed > peak.speedDegSec) {
          peak.speedDegSec = speed;
          peak.bone = bone.name;
          peak.speedFrame = frame;
        }
      }
      previous[i].copy(bone.quaternion);
    }
    last = time;
  }
  return { sample, peak };
}
