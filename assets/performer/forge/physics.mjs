import RAPIER from '@dimforge/rapier3d-compat';
import { writeFileSync } from 'node:fs';

// SI units. Bake at 240 Hz so frame seeking, partial renders and shutter samples
// are independent of the order in which the browser evaluates frames.
await RAPIER.init();
const hz = 240,
  dt = 1 / hz,
  gravity = 9.81,
  r = 0.083,
  catchTime = 1.055;
const world = new RAPIER.World({ x: 0, y: -gravity, z: 0 });
world.timestep = dt;
const marble = world.createRigidBody(
  RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(1.665, 1.59, 0.366)
    .setLinvel(-1.19, 0, -0.129)
    .setAngvel({ x: -1, y: 4, z: 4 })
    .setCcdEnabled(true),
);
world.createCollider(
  RAPIER.ColliderDesc.ball(r).setMass(0.12).setRestitution(0.803).setFriction(0.07),
  marble,
);
world.createCollider(
  RAPIER.ColliderDesc.cuboid(6, 0.12, 6)
    .setTranslation(0, -0.12, 0)
    .setRestitution(0.803)
    .setFriction(0.07),
);
const path = [],
  impacts = [];
let previous = 0;
for (let i = 0; i <= Math.ceil(hz * catchTime); i++) {
  const { x, y, z } = marble.translation(),
    q = marble.rotation(),
    v = marble.linvel().y;
  if (v > 0 && previous < 0) impacts.push(i * dt);
  previous = v;
  path.push([x, Math.max(r, y), z, q.x, q.y, q.z, q.w].map((x) => +x.toFixed(7)));
  world.step();
}
world.free();
const output = { hz, r, gravity, catchTime, impacts, path };
console.log('Floor impact', impacts, 'capture', path.at(-1));
writeFileSync('src/shared/flight.json', JSON.stringify(output) + '\n');
