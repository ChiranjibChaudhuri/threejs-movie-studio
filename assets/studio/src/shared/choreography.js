// Seek-deterministic spatial blocking, action beat choreography, ensemble
// formations, 180-degree line-of-action checks and actor separation checks.
import { Vector3 } from 'three';
import { seeded } from './motion.js';

const toVec3 = (v, label = 'vector') => {
  if (v?.isVector3) return v.clone();
  if (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite))
    return new Vector3(v[0], v[1], v[2]);
  throw Error('Invalid ' + label);
};

const lerpAngle = (a, b, t) => {
  const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + diff * t;
};

const EASINGS = {
  linear: (t) => t,
  smooth: (t) => t * t * (3 - 2 * t),
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) * (1 - t),
};

export function blockingTrack(
  marks,
  { defaultSpeed = 1.35, stepLength = 0.68, turnLead = 0.25 } = {},
) {
  if (!Array.isArray(marks) || !marks.length)
    throw Error('blockingTrack requires at least one mark');
  if (!Number.isFinite(defaultSpeed) || defaultSpeed <= 0)
    throw Error('defaultSpeed must be positive');
  if (!Number.isFinite(stepLength) || stepLength <= 0)
    throw Error('stepLength must be positive');
  if (!Number.isFinite(turnLead) || turnLead < 0)
    throw Error('turnLead must be non-negative');

  const parsed = marks.map((m, i) => {
    if (!m || !Number.isFinite(m.at) || (i && m.at <= marks[i - 1].at))
      throw Error('blockingTrack marks need strictly increasing finite at times');
    const easeName = m.ease ?? 'smooth';
    if (!Object.hasOwn(EASINGS, easeName))
      throw Error('Unknown blocking ease: ' + easeName);
    const hold = m.hold ?? 0;
    if (!Number.isFinite(hold) || hold < 0)
      throw Error('blockingTrack hold must be non-negative');
    return {
      index: i,
      at: m.at,
      to: toVec3(m.to, 'marks[' + i + '].to'),
      hold,
      yaw: m.yaw,
      face: m.face,
      ease: easeName,
      gait: m.gait ?? 'walk',
    };
  });

  // Precompute cumulative distance at each mark so stride phase seeks deterministically.
  const cumDist = [0];
  const segDist = [0];
  const segHeading = [0];
  for (let i = 1; i < parsed.length; i++) {
    const dx = parsed[i].to.x - parsed[i - 1].to.x;
    const dz = parsed[i].to.z - parsed[i - 1].to.z;
    const d = Math.hypot(dx, dz);
    segDist.push(d);
    cumDist.push(cumDist[i - 1] + d);
    segHeading.push(d > 1e-6 ? Math.atan2(dx, dz) : segHeading[i - 1]);
  }
  if (parsed.length > 1) segHeading[0] = segHeading[1];

  function resolveFace(face, pos, actorLookup) {
    if (face === undefined) return null;
    if (typeof face === 'string') {
      const target = actorLookup?.(face);
      if (!target) return null;
      const p = toVec3(target, 'actor target');
      return Math.atan2(p.x - pos.x, p.z - pos.z);
    }
    const p = toVec3(face, 'mark.face');
    return Math.atan2(p.x - pos.x, p.z - pos.z);
  }

  function rawSample(time, actorLookup) {
    if (!Number.isFinite(time)) throw Error('blockingTrack sample expects finite time');
    const first = parsed[0];
    const last = parsed.at(-1);

    if (time <= first.at || parsed.length === 1) {
      const yaw =
        resolveFace(first.face, first.to, actorLookup) ?? first.yaw ?? segHeading[0] ?? 0;
      return {
        position: first.to.clone(),
        velocity: new Vector3(),
        speed: 0,
        heading: segHeading[0] ?? 0,
        facing: yaw,
        moving: false,
        gait: first.gait,
        distance: 0,
        stridePhase: 0,
        supportFoot: 'both',
        footLift: { left: 0, right: 0 },
        beatIndex: 0,
        activeBeat: first,
      };
    }

    if (time >= last.at) {
      const yaw =
        resolveFace(last.face, last.to, actorLookup) ?? last.yaw ?? segHeading.at(-1) ?? 0;
      const dist = cumDist.at(-1);
      return {
        position: last.to.clone(),
        velocity: new Vector3(),
        speed: 0,
        heading: segHeading.at(-1) ?? 0,
        facing: yaw,
        moving: false,
        gait: last.gait,
        distance: dist,
        stridePhase: (dist / (stepLength * 2)) % 1,
        supportFoot: 'both',
        footLift: { left: 0, right: 0 },
        beatIndex: last.index,
        activeBeat: last,
      };
    }

    let i = 0;
    while (i + 1 < parsed.length && parsed[i + 1].at < time) i++;
    const a = parsed[i];
    const b = parsed[i + 1];
    const moveStart = a.at + Math.min(a.hold, (b.at - a.at) * 0.99);
    const moveDur = Math.max(1e-6, b.at - moveStart);
    const holding = time < moveStart;
    const rawU = holding ? 0 : Math.max(0, Math.min(1, (time - moveStart) / moveDur));
    const easeFn = EASINGS[b.ease];
    const u = easeFn(rawU);

    const position = a.to.clone().lerp(b.to, u);
    const distance = cumDist[i] + segDist[i + 1] * u;
    const moving = !holding && segDist[i + 1] > 1e-6;

    // Finite-difference velocity for smooth speed reading.
    const dt = 0.005;
    let velocity = new Vector3();
    if (moving) {
      const u0 = easeFn(Math.max(0, rawU - dt / moveDur));
      const u1 = easeFn(Math.min(1, rawU + dt / moveDur));
      const span = Math.max(1e-6, (Math.min(1, rawU + dt / moveDur) - Math.max(0, rawU - dt / moveDur)) * moveDur);
      velocity.subVectors(b.to, a.to).multiplyScalar((u1 - u0) / span);
    }
    const speed = velocity.length();
    const heading = segHeading[i + 1];

    // Turn lead: anticipate next segment heading slightly before leaving hold.
    let autoHeading = heading;
    if (holding && i > 0) {
      const leadStart = Math.max(a.at, moveStart - turnLead);
      const tLead = turnLead > 0 ? Math.max(0, Math.min(1, (time - leadStart) / turnLead)) : 1;
      autoHeading = lerpAngle(segHeading[i], heading, EASINGS.smooth(tLead));
    }

    const yawA = resolveFace(a.face, position, actorLookup) ?? a.yaw;
    const yawB = resolveFace(b.face, position, actorLookup) ?? b.yaw;
    let facing = autoHeading;
    if (yawA !== undefined && yawB !== undefined) facing = lerpAngle(yawA, yawB, u);
    else if (yawB !== undefined) facing = lerpAngle(autoHeading, yawB, u);
    else if (yawA !== undefined) facing = holding ? yawA : lerpAngle(yawA, autoHeading, Math.min(1, u * 3));

    const stridePhase = (distance / (stepLength * 2)) % 1;
    let supportFoot = 'both';
    let leftLift = 0;
    let rightLift = 0;
    if (moving) {
      if (stridePhase < 0.5) {
        supportFoot = 'left';
        const p = stridePhase * 2;
        rightLift = 0.09 * Math.sin(Math.PI * p);
      } else {
        supportFoot = 'right';
        const p = (stridePhase - 0.5) * 2;
        leftLift = 0.09 * Math.sin(Math.PI * p);
      }
    }

    return {
      position,
      velocity,
      speed,
      heading,
      facing,
      moving,
      gait: b.gait,
      distance,
      stridePhase,
      supportFoot,
      footLift: { left: leftLift, right: rightLift },
      beatIndex: i,
      activeBeat: holding ? a : b,
    };
  }

  function footContacts(duration, { fps = 24, start = 0 } = {}) {
    if (!Number.isFinite(duration) || duration <= 0)
      throw Error('footContacts requires positive duration');
    if (!Number.isFinite(fps) || fps <= 0)
      throw Error('footContacts requires positive fps');
    const step = 1 / fps;
    const totalSteps = Math.max(1, Math.ceil(duration * fps));
    const windows = { left: [], right: [] };
    const open = { left: null, right: null };

    for (let s = 0; s <= totalSteps; s++) {
      const t = Math.min(start + duration, start + s * step);
      const st = rawSample(t);
      const leftPlanted = st.supportFoot === 'left' || st.supportFoot === 'both';
      const rightPlanted = st.supportFoot === 'right' || st.supportFoot === 'both';
      for (const [foot, planted] of [
        ['left', leftPlanted],
        ['right', rightPlanted],
      ]) {
        if (planted && open[foot] === null) open[foot] = t;
        else if (!planted && open[foot] !== null) {
          if (t - open[foot] >= step * 0.5) windows[foot].push({ start: open[foot], end: t });
          open[foot] = null;
        }
      }
    }
    const endT = start + duration;
    for (const foot of ['left', 'right']) {
      if (open[foot] !== null && endT - open[foot] >= step * 0.5)
        windows[foot].push({ start: open[foot], end: endT });
    }
    return windows;
  }

  return { marks: parsed, sample: rawSample, footContacts };
}

export function actionSequence(beats) {
  if (!Array.isArray(beats) || !beats.length)
    throw Error('actionSequence requires at least one beat');
  const parsed = beats.map((b, i) => {
    if (!b || !Number.isFinite(b.at) || (i && b.at <= beats[i - 1].at))
      throw Error('actionSequence beats need strictly increasing finite at times');
    const anticipation = b.anticipation ?? 0.16;
    const drive = b.drive ?? 0.12;
    const hold = b.hold ?? 0.04;
    const hitstop = b.hitstop ?? 0;
    const followThrough = b.followThrough ?? 0.22;
    const recovery = b.recovery ?? 0.24;
    const intensity = b.intensity ?? 1;
    for (const [k, v] of Object.entries({
      anticipation,
      drive,
      hold,
      hitstop,
      followThrough,
      recovery,
      intensity,
    })) {
      if (!Number.isFinite(v) || v < 0)
        throw Error('actionSequence beat ' + i + ' invalid ' + k);
    }
    const impactTime = b.at + anticipation + drive;
    const apexEnd = impactTime + hold + hitstop;
    const followEnd = apexEnd + followThrough;
    const end = followEnd + recovery;
    return {
      ...b,
      id: b.id ?? 'beat-' + i,
      anticipation,
      drive,
      hold,
      hitstop,
      followThrough,
      recovery,
      intensity,
      impactTime,
      apexEnd,
      followEnd,
      end,
    };
  });

  function sample(time) {
    if (!Number.isFinite(time)) throw Error('actionSequence expects finite time');
    let beat = null;
    for (const b of parsed) {
      if (time >= b.at && time <= b.end) beat = b;
    }
    if (!beat) {
      return {
        phase: 'idle',
        localProgress: 0,
        energy: 0,
        signedCharge: 0,
        hitstop: false,
        activeBeat: null,
        impactTime: null,
      };
    }

    const { at, anticipation, drive, hold, hitstop, followThrough, recovery, intensity, impactTime, apexEnd, followEnd, end } = beat;
    if (time < at + anticipation) {
      const p = anticipation > 0 ? (time - at) / anticipation : 1;
      const e = EASINGS.smooth(p);
      return {
        phase: 'anticipation',
        localProgress: p,
        energy: e * 0.45 * intensity,
        signedCharge: -intensity * e,
        hitstop: false,
        activeBeat: beat,
        impactTime,
      };
    }
    if (time < impactTime) {
      const p = drive > 0 ? (time - (at + anticipation)) / drive : 1;
      const e = EASINGS.in(p);
      return {
        phase: 'drive',
        localProgress: p,
        energy: (0.45 + 0.55 * e) * intensity,
        signedCharge: intensity * (-1 + 2 * e),
        hitstop: false,
        activeBeat: beat,
        impactTime,
      };
    }
    if (time < apexEnd) {
      const span = hold + hitstop;
      const p = span > 0 ? (time - impactTime) / span : 1;
      const inHitstop = hitstop > 0 && time < impactTime + hitstop;
      return {
        phase: 'apex',
        localProgress: p,
        energy: intensity,
        signedCharge: intensity,
        hitstop: inHitstop,
        activeBeat: beat,
        impactTime,
      };
    }
    if (time < followEnd) {
      const p = followThrough > 0 ? (time - apexEnd) / followThrough : 1;
      const decay = 1 - EASINGS.out(p) * 0.65;
      return {
        phase: 'followThrough',
        localProgress: p,
        energy: intensity * decay,
        signedCharge: intensity * decay,
        hitstop: false,
        activeBeat: beat,
        impactTime,
      };
    }
    const p = recovery > 0 ? (time - followEnd) / recovery : 1;
    const decay = 0.35 * (1 - EASINGS.smooth(p));
    return {
      phase: 'recovery',
      localProgress: p,
      energy: intensity * decay,
      signedCharge: intensity * decay,
      hitstop: false,
      activeBeat: beat,
      impactTime,
    };
  }

  function contactTimes() {
    return parsed.map((b) => ({
      id: b.id,
      time: b.impactTime,
      actor: b.actor ?? null,
      target: b.target ?? null,
      kind: b.kind ?? 'contact',
      intensity: b.intensity,
      hitstop: b.hitstop,
    }));
  }

  function reactionTrack(targetId, { lag = 0.04, duration = 0.45 } = {}) {
    const incoming = parsed.filter((b) => b.target === targetId);
    return (time) => {
      if (!Number.isFinite(time)) throw Error('reactionTrack expects finite time');
      let best = null;
      for (const b of incoming) {
        const start = b.impactTime + lag;
        const elapsed = time - start;
        if (elapsed >= 0 && elapsed < duration) {
          const u = elapsed / duration;
          const env = Math.sin(Math.min(1, u * 4) * Math.PI * 0.5) * Math.exp(-3.4 * u);
          const candidate = {
            active: true,
            intensity: b.intensity,
            envelope: env * b.intensity,
            sourceBeat: b,
            elapsed,
          };
          if (!best || candidate.envelope > best.envelope) best = candidate;
        }
      }
      return best ?? { active: false, intensity: 0, envelope: 0, sourceBeat: null, elapsed: 0 };
    };
  }

  return { beats: parsed, sample, contactTimes, reactionTrack };
}

export function formation(
  count,
  {
    layout = 'arc',
    center = [0, 0, 0],
    spacing = 1.2,
    radius = 2.5,
    angleSpan = Math.PI * 0.75,
    facing = 'center',
    seed = 1,
    jitter = 0,
  } = {},
) {
  if (!Number.isInteger(count) || count < 1)
    throw Error('formation count must be a positive integer');
  const origin = toVec3(center, 'center');
  const rand = seeded(seed);
  const out = [];

  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    let x = 0;
    let z = 0;
    if (layout === 'line') {
      x = (i - (count - 1) * 0.5) * spacing;
    } else if (layout === 'arc') {
      const a = -angleSpan * 0.5 + angleSpan * t;
      x = Math.sin(a) * radius;
      z = Math.cos(a) * radius;
    } else if (layout === 'v') {
      const side = i === 0 ? 0 : i % 2 === 1 ? -1 : 1;
      const rank = i === 0 ? 0 : Math.ceil(i / 2);
      x = side * rank * spacing * 0.8;
      z = rank * spacing * 0.8;
    } else if (layout === 'staggered') {
      const row = Math.floor(i / 3);
      const col = i % 3;
      x = (col - 1) * spacing + (row % 2 ? spacing * 0.5 : 0);
      z = row * spacing * 0.9;
    } else if (layout === 'cluster') {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * radius;
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
    } else {
      throw Error('Unknown formation layout: ' + layout);
    }

    if (jitter > 0) {
      x += (rand() - 0.5) * 2 * jitter;
      z += (rand() - 0.5) * 2 * jitter;
    }
    const position = new Vector3(origin.x + x, origin.y, origin.z + z);
    let yaw = 0;
    if (facing === 'center') yaw = Math.atan2(origin.x - position.x, origin.z - position.z);
    else if (typeof facing === 'number' && Number.isFinite(facing)) yaw = facing;
    else if (Array.isArray(facing) || facing?.isVector3) {
      const f = toVec3(facing, 'facing');
      yaw = Math.atan2(f.x - position.x, f.z - position.z);
    }
    out.push({ index: i, position, yaw, stagger: +(rand() * 0.35).toFixed(4) });
  }
  return out;
}

export function checkLineOfAction(cameraPos, actorA, actorB) {
  const cam = toVec3(cameraPos, 'cameraPos');
  const a = toVec3(actorA, 'actorA');
  const b = toVec3(actorB, 'actorB');
  const abX = b.x - a.x;
  const abZ = b.z - a.z;
  const len = Math.hypot(abX, abZ);
  if (len < 1e-6) {
    return {
      side: 0,
      distanceToLine: cam.distanceTo(a),
      nearAxis: true,
      screenOrder: ['A', 'B'],
      crossed: () => false,
    };
  }
  const acX = cam.x - a.x;
  const acZ = cam.z - a.z;
  const cross = abX * acZ - abZ * acX;
  const side = Math.abs(cross) < 1e-6 ? 0 : Math.sign(cross);
  const distanceToLine = Math.abs(cross) / len;
  const nearAxis = distanceToLine < 0.15;

  // Camera forward points toward midpoint of A and B in XZ plane.
  const midX = (a.x + b.x) * 0.5;
  const midZ = (a.z + b.z) * 0.5;
  const fwdX = midX - cam.x;
  const fwdZ = midZ - cam.z;
  // Right vector in Y-up XZ plane: forward × up = (-fwdZ, 0, fwdX).
  const rightDot = -fwdZ * abX + fwdX * abZ;
  const screenOrder = rightDot >= 0 ? ['A', 'B'] : ['B', 'A'];

  return {
    side,
    distanceToLine,
    nearAxis,
    screenOrder,
    crossed: (prev) => Boolean(prev && prev.side && side && prev.side !== side),
  };
}

export function checkBlocking(actorTracks, times, { minSeparation = 0.45 } = {}) {
  if (!actorTracks || typeof actorTracks !== 'object')
    throw Error('checkBlocking requires actorTracks object');
  if (!Array.isArray(times)) throw Error('checkBlocking requires times array');
  const names = Object.keys(actorTracks);
  const issues = [];
  for (const t of times) {
    const positions = names.map((name) => {
      const fn = actorTracks[name];
      const res = typeof fn === 'function' ? fn(t) : fn;
      return { name, pos: toVec3(res?.position ?? res, name) };
    });
    for (let i = 0; i < positions.length; i++) {
      for (let j = i + 1; j < positions.length; j++) {
        const d = positions[i].pos.distanceTo(positions[j].pos);
        if (d < minSeparation) {
          issues.push({
            time: t,
            a: positions[i].name,
            b: positions[j].name,
            distance: d,
          });
        }
      }
    }
  }
  return issues;
}
