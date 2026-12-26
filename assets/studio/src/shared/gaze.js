import * as T from 'three';

// Use on independently pivoted eyes with +Z forward and +Y up in their local rest frames.
// Aim after head posing. Each eye sees the same world target from a different origin.
export function aimEyes(eyes, { yaw = 0.48, pitch = 0.34 } = {}) {
  if (!eyes.length || !(yaw > 0 && pitch > 0)) throw Error('Supply eyes and positive angular limits');
  const rest = eyes.map((eye) => eye.quaternion.clone());
  const direction = new T.Vector3(),
    delta = new T.Quaternion(),
    angles = new T.Euler();
  return (target) =>
    eyes.map((eye, i) => {
      eye.quaternion.copy(rest[i]);
      eye.worldToLocal(direction.copy(target));
      const x = Math.atan2(direction.x, direction.z);
      const y = Math.atan2(direction.y, Math.hypot(direction.x, direction.z));
      const h = T.MathUtils.clamp(x, -yaw, yaw),
        v = T.MathUtils.clamp(y, -pitch, pitch);
      eye.quaternion.multiply(delta.setFromEuler(angles.set(-v, h, 0, 'YXZ')));
      const dot = Math.cos(y) * Math.cos(v) * Math.cos(x - h) + Math.sin(y) * Math.sin(v);
      return {
        yaw: h,
        pitch: v,
        limited: x !== h || y !== v,
        errorDegrees: T.MathUtils.radToDeg(Math.acos(T.MathUtils.clamp(dot, -1, 1))),
      };
    });
}
