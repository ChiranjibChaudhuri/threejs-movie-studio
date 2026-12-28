import * as T from 'three';
import { segments } from './human-detail.js';
import { motionTrack } from './human-motion.js';

// Continuous, weighted limb along local -Y. Two moving segments and a third
// bone on the hinge bisector preserve the rounded joint on deep flexion.
// Profile knots specify distance along the limb, depth and width in metres.
export function anatomicalLimb(
  parent,
  links,
  material,
  { detail = 'high', upper, lower, profile, flex = 0.14, folds = 0, socket },
) {
  const curve = motionTrack(profile),
    cols = segments(detail, 36),
    rows = segments(detail, 46);
  const geometry = new T.BufferGeometry();
  const p = [],
    uv = [],
    joints = [],
    weights = [],
    indices = [],
    morph = [];
  const start = profile[0][0],
    end = profile.at(-1)[0];
  for (let j = 0; j <= rows; j++) {
    const u = j / rows,
      d = T.MathUtils.lerp(start, end, u),
      [depth, width] = curve(d);
    const hinge =
      1 - T.MathUtils.smoothstep(Math.abs(d - upper), 0.006, Math.min(upper, lower) * 0.34);
    const swell = Math.exp(-(((d - upper * 0.55) / (upper * 0.28)) ** 2));
    for (let i = 0; i <= cols; i++) {
      const v = i / cols,
        t = 2 * Math.PI * v,
        c = Math.cos(t),
        s = Math.sin(t);
      const grain =
        1 +
        folds *
          (Math.sin(61 * u + 2 * c) +
            0.55 * Math.sin(104 * u - 3 * s + 5 * c) +
            0.48 * Math.cos(10 * t + 4 * u));
      const x = c * depth * grain,
        z = s * width * grain;
      p.push(x, -d, z);
      uv.push(v, 1 - u);
      const collar =
        socket && d < upper * 0.25
          ? (1 - T.MathUtils.smoothstep(d, start, 0.25 * upper)) * (1 - hinge)
          : 0;
      joints.push(0, 1, 2, socket ? 3 : 0);
      weights.push(d < upper ? 1 - hinge - collar : 0, hinge, d >= upper ? 1 - hinge : 0, collar);
      morph.push(x * flex * swell * (1 - 0.45 * c), 0, z * (0.08 * swell + 0.065 * hinge));
      const k = j * (cols + 1) + i;
      if (i && j) indices.push(k - cols - 2, k - cols - 1, k, k - cols - 2, k, k - 1);
    }
  }
  geometry.setIndex(indices);
  geometry.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(joints, 4));
  geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4));
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = [new T.Float32BufferAttribute(morph, 3)];
  geometry.computeVertexNormals();
  const normal = geometry.attributes.normal;
  for (let i = 0; i <= rows; i++) {
    const a = i * (cols + 1),
      b = a + cols;
    const n = new T.Vector3()
      .fromBufferAttribute(normal, a)
      .add(new T.Vector3().fromBufferAttribute(normal, b))
      .normalize();
    normal.setXYZ(a, n.x, n.y, n.z);
    normal.setXYZ(b, n.x, n.y, n.z);
  }
  const skin = new T.SkinnedMesh(geometry, material);
  const names = ['proximal', 'fold', 'distal'];
  if (socket) names.push('clavicle');
  const bones = names.map((name) => {
    const b = new T.Bone();
    b.name = name;
    skin.add(b);
    return b;
  });
  bones[1].position.y = bones[2].position.y = -upper;
  skin.updateMatrixWorld(true);
  skin.bind(new T.Skeleton(bones));
  skin.castShadow = skin.receiveShadow = true;
  skin.frustumCulled = false;
  parent.add(skin);
  const [a, b] = links;
  const axisA = new T.Vector3(),
    axisB = new T.Vector3();
  function update() {
    bones[0].position.copy(a.position);
    bones[0].quaternion.copy(a.quaternion);
    bones[1].position.copy(b.position);
    bones[2].position.copy(b.position);
    bones[1].quaternion.slerpQuaternions(a.quaternion, b.quaternion, 0.5);
    bones[2].quaternion.copy(b.quaternion);
    axisA.set(0, -1, 0).applyQuaternion(a.quaternion);
    axisB.set(0, -1, 0).applyQuaternion(b.quaternion);
    if (socket) {
      // Roll the deltoid back into the moving collar instead of rotating the
      // entire shoulder cap with the humerus on overhead reaches.
      const inward = socket().sub(a.position).normalize().negate();
      const turn = new T.Quaternion().setFromUnitVectors(axisA, inward);
      bones[3].position.copy(a.position);
      bones[3].quaternion.copy(a.quaternion).premultiply(turn);
    }
    skin.morphTargetInfluences[0] = T.MathUtils.smoothstep(1 - axisA.dot(axisB), 0.04, 1.45);
  }
  return { mesh: skin, update };
}
