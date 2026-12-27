import { Vector3, Quaternion, MathUtils } from 'three';

// One WASM instance, one isolated world per take. Build all colliders before
// stepping. The resulting transform tracks support arbitrary timeline seeks.
let ready;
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
    tracks = new Map();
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
        world.step(queue);
        queue.drainCollisionEvents((a, b, started) => {
          if (started) events.push({ time, a: names.get(a), b: names.get(b) });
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
  return {
    hz,
    seconds,
    events,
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
