import { Vector3 } from 'three';
import { readRig } from './express.mjs';
import { sorter, releaseTime, filmTime, storyTime } from '../src/shared/sorter.js';
import { catchTime } from '../src/shared/fern.js';

const sims = new WeakMap();
async function rehearse(fps) {
  const actor = await readRig();
  const { track, parts, motion, release, velocity } = await sorter(actor);
  const sequence = [
    ['bell', 'chute'],
    ['bell', 'paddle'],
    ['paddle', 'tag0'],
    ...Array.from({ length: 6 }, (_, i) => ['tag' + i, 'tag' + (i + 1)]),
    ['tag6', 'parcel02'],
  ];
  let last = 0;
  const moments = sequence.map(([a, b]) => {
    const hit = track.events.find(
      (e) => e.time > last && ((e.a === a && e.b === b) || (e.b === a && e.a === b)),
    );
    if (!hit) throw Error('Missing or out-of-order contact ' + a + ' / ' + b);
    last = hit.time;
    return { a, b, seconds: hit.time, frame: Math.ceil(fps * filmTime(hit.time + releaseTime)) };
  });
  const parcels = parts.filter((p) => p.kind === 'parcel');
  const end = track.seconds;
  for (const p of parcels) {
    const before = track.sample(p.name, last - 1 / track.hz).position;
    if (before.distanceTo(new Vector3(...p.centre)) > 0.025)
      throw Error(p.name + ' moved before impact');
  }
  const fallen = parcels.filter((p) => track.sample(p.name, end).position.y < 0.5);
  if (
    fallen.length < 4 ||
    !track.events.some(
      (e) => [e.a, e.b].includes('floor') && [e.a, e.b].some((n) => n.startsWith('parcel')),
    )
  )
    throw Error('Missing parcel spill');
  const first = track.sample('bell', 0);
  const speedError = track
    .sample('bell', 1 / track.hz)
    .position.sub(first.position)
    .multiplyScalar(track.hz)
    .distanceTo(velocity);
  if (
    first.position.distanceTo(release.center) > 1e-5 ||
    first.quaternion.angleTo(release.spin) > 1e-4 ||
    speedError > 0.05
  )
    throw Error('Discontinuous hand release');
  return {
    actor,
    motion,
    moments,
    fallen: fallen.length,
    speedError,
    releaseVelocity: velocity.toArray(),
  };
}
export async function inspect({ shot }, film) {
  if (!sims.has(film)) sims.set(film, rehearse(film.fps));
  const { actor, motion, moments, fallen, speedError, releaseVelocity } = await sims.get(film);
  const offset = shot.offset ?? 0;
  let reach = 0,
    grip = 0,
    plant = 0;
  const locked = new Map();
  for (let i = 0; i < shot.frames; i++) {
    const time = storyTime((i + offset) / film.fps);
    const state = motion(time);
    reach = Math.max(reach, state.drift, state.miss);
    if (time >= catchTime && time < releaseTime)
      grip = Math.max(grip, state.contact.distanceTo(state.center));
    for (const [side, start, stop] of [
      ['L', 2.08, 2.72],
      ['R', 2.66, 3.27],
    ]) {
      const key = time <= start ? 'before' : time >= stop ? 'after' : null;
      if (!key) continue;
      for (const joint of ['Ankle', 'Toe']) {
        const name = joint + side,
          p = actor.getObjectByName(name).getWorldPosition(new Vector3());
        if (!locked.has(name + key)) locked.set(name + key, p);
        plant = Math.max(plant, p.distanceTo(locked.get(name + key)));
      }
    }
  }
  const result = {
    reach,
    grip,
    plant,
    fallen,
    speedError,
    releaseVelocity,
    moments: moments.filter((e) => e.frame >= offset && e.frame < offset + shot.frames),
  };
  if (!(Math.max(reach, grip, plant) < 0.001))
    throw Error('Check hand and foot locks ' + JSON.stringify(result));
  return { result, events: [] };
}
