import * as T from 'three';
import { curve, fbm1D } from './motion.js';

// Convert 35mm-equivalent focal length (mm) and aspect ratio to vertical FOV in degrees.
export function focalToFov(focalMm, aspect, sensorWidthMm = 36) {
  if (
    !Number.isFinite(focalMm) ||
    focalMm <= 0 ||
    !Number.isFinite(aspect) ||
    aspect <= 0 ||
    !Number.isFinite(sensorWidthMm) ||
    sensorWidthMm <= 0
  )
    throw Error('focalToFov requires positive finite focalMm, aspect and sensorWidthMm');
  return (2 * Math.atan(sensorWidthMm / (2 * aspect * focalMm)) * 180) / Math.PI;
}

const isKeyArray = (v) =>
  Array.isArray(v) &&
  v.length > 0 &&
  (Array.isArray(v[0]) || (v[0] && typeof v[0] === 'object' && Array.isArray(v[0].values)));

function sampleVec3(spec, time, mode, out) {
  if (spec && typeof spec === 'object' && !Array.isArray(spec) && spec.object) {
    spec.object.updateWorldMatrix(true, false);
    spec.object.getWorldPosition(out);
    if (Array.isArray(spec.offset)) {
      out.x += spec.offset[0] ?? 0;
      out.y += spec.offset[1] ?? 0;
      out.z += spec.offset[2] ?? 0;
    }
    return out;
  }
  if (isKeyArray(spec)) {
    const v = curve(spec, time, { mode });
    return out.set(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0);
  }
  if (Array.isArray(spec) && spec.length === 3 && spec.every(Number.isFinite))
    return out.set(spec[0], spec[1], spec[2]);
  if (spec?.isVector3) return out.copy(spec);
  throw Error('Invalid camera vector or target spec');
}

function sampleScalar(spec, time, mode, fallback) {
  if (spec === undefined) return fallback;
  if (typeof spec === 'number' && Number.isFinite(spec)) return spec;
  if (isKeyArray(spec)) return curve(spec, time, { mode })[0];
  throw Error('Invalid camera scalar spec');
}

// Declarative, seek-deterministic camera rig with 35mm focal length, splines,
// optional handheld breathing, target tracking and world-space auto-focus.
export function cameraRig(camera, config = {}) {
  if (!camera?.isPerspectiveCamera) throw Error('cameraRig requires a PerspectiveCamera');
  const {
    sensorWidth = 36,
    position = [0, 1.6, 5],
    target = [0, 1.4, 0],
    focal,
    roll = 0,
    focusTarget,
    mode = 'catmull',
    handheld,
    up = [0, 1, 0],
  } = config;
  const pos = new T.Vector3();
  const aim = new T.Vector3();
  const fwd = new T.Vector3();
  const focusPt = new T.Vector3();
  const upVec = new T.Vector3(...up);
  const rollQuat = new T.Quaternion();
  const zAxis = new T.Vector3(0, 0, 1);

  return function poseCamera(timing = {}) {
    const time = timing.time ?? timing.t ?? 0;
    if (!Number.isFinite(time)) throw Error('cameraRig expects finite time');

    sampleVec3(position, time, mode, pos);
    sampleVec3(target, time, mode, aim);

    let rollAngle = sampleScalar(roll, time, mode, 0);
    if (handheld) {
      const {
        amplitude = 0.004,
        frequency = 1.6,
        rollAmplitude = 0.002,
        seed = 1,
      } = handheld === true ? {} : handheld;
      const sx = fbm1D(time * frequency, 3, seed);
      const sy = fbm1D(time * frequency + 17.3, 3, seed + 101);
      const sz = fbm1D(time * frequency + 41.7, 3, seed + 211);
      pos.x += sx * amplitude;
      pos.y += sy * amplitude;
      pos.z += sz * amplitude * 0.5;
      rollAngle += fbm1D(time * frequency * 0.7 + 9.2, 2, seed + 307) * rollAmplitude;
    }

    if (focal !== undefined) {
      const mm = sampleScalar(focal, time, mode, 35);
      camera.fov = focalToFov(mm, camera.aspect || 16 / 9, sensorWidth);
      camera.updateProjectionMatrix();
    }

    camera.up.copy(upVec);
    camera.position.copy(pos);
    camera.lookAt(aim);
    if (rollAngle) {
      rollQuat.setFromAxisAngle(zAxis, rollAngle);
      camera.quaternion.multiply(rollQuat);
    }
    camera.updateMatrixWorld(true);

    let focus;
    if (typeof focusTarget === 'number' && Number.isFinite(focusTarget)) {
      focus = focusTarget;
    } else if (focusTarget !== undefined) {
      if (isKeyArray(focusTarget) && focusTarget[0].length === 2) {
        focus = sampleScalar(focusTarget, time, mode, pos.distanceTo(aim));
      } else {
        sampleVec3(focusTarget, time, mode, focusPt);
        camera.getWorldDirection(fwd);
        focus = Math.max(camera.near, focusPt.sub(camera.position).dot(fwd));
      }
    } else {
      camera.getWorldDirection(fwd);
      focus = Math.max(camera.near, aim.clone().sub(camera.position).dot(fwd));
    }
    camera.focusDistance = focus;
    return { focus };
  };
}
