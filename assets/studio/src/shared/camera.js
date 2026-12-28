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
    impulses,
    up = [0, 1, 0],
  } = config;
  const pos = new T.Vector3();
  const aim = new T.Vector3();
  const fwd = new T.Vector3();
  const focusPt = new T.Vector3();
  const upVec = new T.Vector3(...up);
  const rollQuat = new T.Quaternion();
  const zAxis = new T.Vector3(0, 0, 1);
  const impulseList = Array.isArray(impulses) ? impulses : [];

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

    // Deterministic, sub-frame-safe impact impulses (frequencies stay below Nyquist).
    for (const imp of impulseList) {
      const { at, strength = 0.05, decay = 8, duration = 0.45, roll: rollGain = 0.4, seed = 1 } = imp;
      const dt = time - at;
      if (dt > 0 && dt < duration) {
        const ramp = Math.min(1, dt / 0.035);
        const tail = 1 - Math.max(0, (dt - duration * 0.65) / (duration * 0.35));
        const env = strength * ramp * Math.exp(-decay * dt) * tail;
        const phase = seed * 1.73;
        aim.x += env * Math.sin(dt * 11.4 + phase);
        aim.y += env * Math.cos(dt * 8.9 + phase * 1.3);
        rollAngle += env * rollGain * Math.cos(dt * 10.1 + phase * 0.7);
      }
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

// Standard cinematography shot-size framing ratios relative to subject height.
export const SHOT_SIZES = {
  ECU: { heightFraction: 0.16, centerFraction: 0.90, headroom: 0.04 },
  CU: { heightFraction: 0.30, centerFraction: 0.86, headroom: 0.07 },
  MCU: { heightFraction: 0.48, centerFraction: 0.78, headroom: 0.10 },
  MS: { heightFraction: 0.72, centerFraction: 0.66, headroom: 0.12 },
  MWS: { heightFraction: 0.96, centerFraction: 0.56, headroom: 0.12 },
  WS: { heightFraction: 1.35, centerFraction: 0.50, headroom: 0.14 },
  EWS: { heightFraction: 2.40, centerFraction: 0.50, headroom: 0.18 },
};

const toV3 = (v, label) => {
  if (v?.isVector3) return v.clone();
  if (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite))
    return new T.Vector3(v[0], v[1], v[2]);
  throw Error('Invalid ' + label);
};

// Solve camera position, target, FOV and focus distance for a classic shot size.
export function frameShot({
  subject,
  facing = [0, 0, 1],
  size = 'MCU',
  focal = 50,
  aspect = 16 / 9,
  sensorWidth = 36,
  subjectHeight = 1.72,
  eyeOffset,
  angleDeg = 20,
  elevationDeg = 0,
  side = 'center',
  headroom,
  leadRoom = 0.12,
} = {}) {
  const preset = SHOT_SIZES[size];
  if (!preset) throw Error('Unknown shot size: ' + size);
  if (!Number.isFinite(subjectHeight) || subjectHeight <= 0)
    throw Error('subjectHeight must be positive');
  const base = toV3(subject, 'subject');
  const faceDir = toV3(facing, 'facing');
  faceDir.y = 0;
  if (faceDir.lengthSq() < 1e-8) faceDir.set(0, 0, 1);
  else faceDir.normalize();

  const fov = focalToFov(focal, aspect, sensorWidth);
  const visibleHeight = subjectHeight * preset.heightFraction;
  const visibleWidth = visibleHeight * aspect;
  const distance = (visibleHeight * 0.5) / Math.tan(T.MathUtils.degToRad(fov) * 0.5);

  const yCenter =
    eyeOffset !== undefined
      ? base.y + eyeOffset - (headroom ?? preset.headroom) * visibleHeight * 0.5
      : base.y + subjectHeight * preset.centerFraction - (headroom ?? preset.headroom) * visibleHeight * 0.25;
  const target = new T.Vector3(base.x, yCenter, base.z);

  const yaw = Math.atan2(faceDir.x, faceDir.z) + T.MathUtils.degToRad(angleDeg);
  const elev = T.MathUtils.degToRad(elevationDeg);
  const horiz = Math.cos(elev) * distance;
  const position = new T.Vector3(
    target.x + Math.sin(yaw) * horiz,
    target.y + Math.sin(elev) * distance,
    target.z + Math.cos(yaw) * horiz,
  );

  // Rule-of-thirds horizontal lead room shift perpendicular to camera forward.
  if (side === 'left' || side === 'right') {
    const fwd = target.clone().sub(position).setY(0).normalize();
    const right = new T.Vector3(-fwd.z, 0, fwd.x);
    const shift = (side === 'left' ? 1 : -1) * leadRoom * visibleWidth;
    target.addScaledVector(right, shift);
  }

  return { position, target, focal, fov, focus: position.distanceTo(target), distance };
}

// Generate matched master, A and B reverse shots strictly on one side of the 180° line.
export function coveragePair(
  actorA,
  actorB,
  {
    cameraSide = 1,
    focal = 50,
    size = 'MCU',
    masterFocal = 35,
    aspect = 16 / 9,
    ots = true,
    otsOffset = 0.42,
    sensorWidth = 36,
  } = {},
) {
  const posA = toV3(actorA?.position ?? actorA, 'actorA.position');
  const posB = toV3(actorB?.position ?? actorB, 'actorB.position');
  const hA = actorA?.height ?? 1.72;
  const hB = actorB?.height ?? 1.72;
  const eyeA = actorA?.eyeOffset ?? hA * 0.90;
  const eyeB = actorB?.eyeOffset ?? hB * 0.90;
  const sideSign = cameraSide < 0 ? -1 : 1;

  const axis = posB.clone().sub(posA);
  axis.y = 0;
  const sep = axis.length();
  const u = sep > 1e-6 ? axis.clone().divideScalar(sep) : new T.Vector3(1, 0, 0);
  // Matches checkLineOfAction cross sign: (abX * perpZ - abZ * perpX) > 0 for perp = (-u.z, 0, u.x).
  const perp = new T.Vector3(-u.z, 0, u.x).multiplyScalar(sideSign);

  const mid = posA.clone().lerp(posB, 0.5);
  mid.y = (posA.y + eyeA + posB.y + eyeB) * 0.5 - 0.14;
  const masterFov = focalToFov(masterFocal, aspect, sensorWidth);
  const halfSpan = Math.max(sep * 0.5 + 0.75, 1.35);
  const masterDist = halfSpan / Math.tan(T.MathUtils.degToRad(masterFov) * 0.5 * aspect);
  const masterPos = mid.clone().addScaledVector(perp, Math.max(2.6, masterDist));
  const master = {
    position: masterPos,
    target: mid,
    focal: masterFocal,
    fov: masterFov,
    focus: masterPos.distanceTo(mid),
    distance: masterPos.distanceTo(mid),
  };

  const preset = SHOT_SIZES[size] ?? SHOT_SIZES.MCU;
  const fov = focalToFov(focal, aspect, sensorWidth);
  const distFor = (h) => (h * preset.heightFraction * 0.5) / Math.tan(T.MathUtils.degToRad(fov) * 0.5);

  const targetA = new T.Vector3(posA.x, posA.y + eyeA - 0.08, posA.z);
  const dA = ots ? Math.max(distFor(hA), sep + 0.65) : distFor(hA);
  const latA = ots ? Math.max(0.32, Math.abs(otsOffset)) : Math.max(0.45, dA * 0.42);
  const posShotA = targetA
    .clone()
    .addScaledVector(u, Math.sqrt(Math.max(0.01, dA * dA - latA * latA)))
    .addScaledVector(perp, latA);
  const shotA = {
    position: posShotA,
    target: targetA,
    focal,
    fov,
    focus: posShotA.distanceTo(targetA),
    distance: posShotA.distanceTo(targetA),
  };

  const targetB = new T.Vector3(posB.x, posB.y + eyeB - 0.08, posB.z);
  const dB = ots ? Math.max(distFor(hB), sep + 0.65) : distFor(hB);
  const latB = ots ? Math.max(0.32, Math.abs(otsOffset)) : Math.max(0.45, dB * 0.42);
  const posShotB = targetB
    .clone()
    .addScaledVector(u, -Math.sqrt(Math.max(0.01, dB * dB - latB * latB)))
    .addScaledVector(perp, latB);
  const shotB = {
    position: posShotB,
    target: targetB,
    focal,
    fov,
    focus: posShotB.distanceTo(targetB),
    distance: posShotB.distanceTo(targetB),
  };

  return { master, shotA, shotB, lineSide: sideSign };
}

// Compute 35mm-equivalent focal length keeping subjectWidth constant at distance.
export function dollyZoomFocal(distance, subjectWidth, aspect, sensorWidth = 36) {
  if (
    !Number.isFinite(distance) ||
    distance <= 0 ||
    !Number.isFinite(subjectWidth) ||
    subjectWidth <= 0 ||
    !Number.isFinite(aspect) ||
    aspect <= 0 ||
    !Number.isFinite(sensorWidth) ||
    sensorWidth <= 0
  )
    throw Error('dollyZoomFocal requires positive finite distance, subjectWidth, aspect and sensorWidth');
  return (sensorWidth * distance) / subjectWidth;
}

// Project a world point into normalized top-left-origin screen coordinates.
export function cameraProject(camera, worldPoint) {
  if (!camera?.isCamera) throw Error('cameraProject requires a Three.js Camera');
  camera.updateMatrixWorld(true);
  const p = toV3(worldPoint, 'worldPoint');
  const view = p.clone().applyMatrix4(camera.matrixWorldInverse);
  const depth = -view.z;
  const ndc = p.project(camera);
  const x = (ndc.x + 1) * 0.5;
  const y = (1 - ndc.y) * 0.5;
  const inFrame = depth > camera.near && depth < camera.far && x >= 0 && x <= 1 && y >= 0 && y <= 1;
  return { x, y, depth, inFrame };
}
