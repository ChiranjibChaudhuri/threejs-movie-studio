import { Vector3, Quaternion, MathUtils } from 'three';

// One WASM instance, one isolated world per take. Build all colliders before
// stepping. The resulting transform tracks support arbitrary timeline seeks.
let ready;
function buildSampler(hz, seconds, events, tracks) {
  return {
    hz,
    seconds,
    events,
    tracks,
    sample(name, time, position = new Vector3(), quaternion = new Quaternion()) {
      const values = tracks.get(name);
      if (!values || !Number.isFinite(time)) throw Error('Choose a moving body and finite time');
      const f = MathUtils.clamp(time, 0, seconds) * hz,
        a = Math.floor(f) * 7,
        b = Math.ceil(f) * 7;
      position.fromArray(values, a).lerp(new Vector3().fromArray(values, b), f % 1);
      quaternion
        .fromArray(values, a + 3)
        .normalize()
        .slerp(new Quaternion().fromArray(values, b + 3).normalize(), f % 1);
      return { position, quaternion };
    },
  };
}

export async function simulate({ seconds, hz = 240, gravity = 9.81 }, build) {
  if (
    !Number.isFinite(seconds) ||
    seconds <= 0 ||
    !Number.isInteger(hz) ||
    hz < 24 ||
    hz > 1000 ||
    !Number.isFinite(gravity) ||
    gravity < 0 ||
    seconds * hz > 1e6
  )
    throw Error('Invalid physics duration, rate or gravity');
  const R = await (ready ??= import('@dimforge/rapier3d-compat').then(async ({ default: R }) => {
    await R.init();
    return R;
  }));
  const world = new R.World({ x: 0, y: -gravity, z: 0 }),
    queue = new R.EventQueue(true);
  world.timestep = 1 / hz;
  const frames = Math.ceil(seconds * hz),
    bodies = new Map(),
    names = new Map(),
    events = [],
    tracks = new Map(),
    preVel = new Map(),
    prePos = new Map();
  function add(name, bodyDesc, colliderDesc) {
    if (!name || bodies.has(name)) throw Error('Choose a unique body name');
    const body = world.createRigidBody(bodyDesc);
    const collider = world.createCollider(
      colliderDesc.setActiveEvents(R.ActiveEvents.COLLISION_EVENTS),
      body,
    );
    names.set(collider.handle, name);
    bodies.set(name, body);
    if (!body.isFixed()) tracks.set(name, new Float32Array((frames + 1) * 7));
    return body;
  }
  try {
    const animate = build({ R, world, add });
    for (let frame = 0; frame <= frames; frame++) {
      const time = frame / hz;
      if (frame) {
        animate?.(time);
        for (const [name, body] of bodies) {
          preVel.set(name, body.linvel());
          prePos.set(name, body.translation());
        }
        world.step(queue);
        queue.drainCollisionEvents((a, b, started) => {
          if (!started) return;
          const nameA = names.get(a),
            nameB = names.get(b);
          const va = preVel.get(nameA) ?? { x: 0, y: 0, z: 0 };
          const vb = preVel.get(nameB) ?? { x: 0, y: 0, z: 0 };
          const pa = prePos.get(nameA) ?? { x: 0, y: 0, z: 0 };
          const pb = prePos.get(nameB) ?? { x: 0, y: 0, z: 0 };
          const speed = Math.hypot(va.x - vb.x, va.y - vb.y, va.z - vb.z);
          events.push({
            time,
            a: nameA,
            b: nameB,
            speed: +speed.toFixed(4),
            position: [
              +((pa.x + pb.x) * 0.5).toFixed(4),
              +((pa.y + pb.y) * 0.5).toFixed(4),
              +((pa.z + pb.z) * 0.5).toFixed(4),
            ],
          });
        });
      }
      for (const [name, values] of tracks) {
        const body = bodies.get(name),
          p = body.translation(),
          q = body.rotation();
        if (!Number.isFinite(p.x + p.y + p.z + q.x + q.y + q.z + q.w))
          throw Error('Invalid physics state for ' + name);
        values.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w], frame * 7);
      }
    }
  } finally {
    queue.free();
    world.free();
  }
  return buildSampler(hz, seconds, events, tracks);
}

// Convert physics collision events into deduplicated frame-accurate foley cues.
export function foleyCues(
  events,
  { fps = 24, minSpeed = 0.2, cooldown = 0.05, timeMap = (t) => t, refSpeed = 3 } = {},
) {
  if (!Array.isArray(events) || !(fps > 0) || !(refSpeed > 0))
    throw Error('foleyCues requires events array and positive fps/refSpeed');
  const lastByPair = new Map();
  const out = [];
  for (const e of events) {
    const speed = e.speed ?? 0;
    if (speed < minSpeed) continue;
    const key = [e.a, e.b].sort().join('\0');
    const prev = lastByPair.get(key);
    if (prev !== undefined && e.time - prev < cooldown) continue;
    lastByPair.set(key, e.time);
    const filmSec = timeMap(e.time);
    const gainDb = Math.max(-36, Math.min(6, +(20 * Math.log10(speed / refSpeed)).toFixed(2)));
    out.push({
      frame: Math.round(filmSec * fps),
      time: +filmSec.toFixed(4),
      a: e.a,
      b: e.b,
      speed,
      gainDb,
    });
  }
  return out;
}

export function serializeTrack(track) {
  const bodies = {};
  for (const [name, values] of track.tracks) bodies[name] = Array.from(values);
  return { hz: track.hz, seconds: track.seconds, events: track.events, bodies };
}

export function deserializeTrack(data) {
  if (!data || !Number.isFinite(data.hz) || !Number.isFinite(data.seconds) || !data.bodies)
    throw Error('Invalid serialized physics track');
  const tracks = new Map();
  for (const [name, values] of Object.entries(data.bodies))
    tracks.set(name, Float32Array.from(values));
  return buildSampler(data.hz, data.seconds, data.events ?? [], tracks);
}

// Node-only cached bake wrapper keyed by deterministic input hash.
export async function cachedSimulate(cachePath, keyData, options, build) {
  const [{ existsSync, readFileSync, writeFileSync, renameSync, mkdirSync }, { createHash }, { dirname }] =
    await Promise.all([import('node:fs'), import('node:crypto'), import('node:path')]);
  const key = createHash('sha256').update(JSON.stringify({ keyData, options })).digest('hex');
  if (existsSync(cachePath)) {
    try {
      const saved = JSON.parse(readFileSync(cachePath, 'utf8'));
      if (saved.key === key) return deserializeTrack(saved.track);
    } catch {
      /* Corrupt cache falls through to recompute. */
    }
  }
  const track = await simulate(options, build);
  mkdirSync(dirname(cachePath), { recursive: true });
  const tmp = cachePath + '.' + process.pid + '.tmp';
  writeFileSync(tmp, JSON.stringify({ key, track: serializeTrack(track) }));
  renameSync(tmp, cachePath);
  return track;
}
