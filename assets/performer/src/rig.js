import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { environment } from './shared/look.js';
import { webglIdentity, verifyGpu } from './shared/gpu.js';
import { bell } from './stages/express.js';
import { expressions, brush } from './shared/coat.js';
import { performanceRig, impacts, catchTime } from './shared/fern.js';
import { freeBell, applyBell } from './shared/dynamics.js';
import { machine } from './stages/dispatch.js';
import { sorter, releaseTime, storyTime, filmTime } from './shared/sorter.js';
const $ = (key) => document.querySelector(key);
async function review() {
  const { film, policy } = await (await fetch('/config.json')).json();
  const dispatch = film.shots.filter((s) => s.stage === 'dispatch');
  const shot = dispatch.length
    ? { frames: Math.max(...dispatch.map((s) => (s.offset ?? 0) + s.frames)) }
    : film.shots.find((s) => s.stage === 'express');
  const fps = film.fps,
    offset = shot.offset ?? 0;
  document.title = film.title + ' · Rig review';
  $('h1').textContent = document.title;
  const canvas = $('canvas'),
    renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: policy.powerPreference });
  const gpu = verifyGpu(webglIdentity(renderer.getContext()), policy);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(32, 1, 0.01, 40);
  scene.background = new T.Color(0x35464c);
  const orbit = new OrbitControls(camera, canvas);
  orbit.minDistance = 0.19;
  orbit.maxDistance = 9;
  orbit.enablePan = false;
  const { scene: actor } = await new GLTFLoader().loadAsync('/media/Fern.glb');
  scene.add(actor);
  const signal = bell(scene),
    face = expressions(actor),
    tail = brush(actor),
    act = performanceRig(actor);
  const sim = dispatch.length ? await sorter(actor) : null;
  const parts = sim ? machine(scene, sim.parts) : null;
  const markers = [
    ['Balance', 0.375],
    ['Bounce', impacts[0]],
    ['Catch', catchTime],
    ['Recoil', 1.21],
  ];
  if (sim) {
    const sorterView = document.createElement('button');
    sorterView.dataset.view = 'Sorter';
    sorterView.textContent = 'Sorter';
    $('#bones').before(sorterView);
    $('#mode').closest('section').style.display = 'none';
    markers.push(['Pivot', 2.55], ['Release', releaseTime]);
    for (const [label, a, b] of [
      ['Paddle', 'bell', 'paddle'],
      ['Spill', 'tag6', 'parcel02'],
      ['Landing', 'parcel10', 'floor'],
    ]) {
      const e = sim.track.events.find((e) => [e.a, e.b].includes(a) && [e.a, e.b].includes(b));
      if (e) markers.push([label, filmTime(releaseTime + e.time)]);
    }
    markers.push(['Reaction', 7.62]);
  } else markers.push(['Look up', 2.9], ['Blink', 3.24]);
  const bones = new T.SkeletonHelper(actor.getObjectByName('Hips'));
  bones.material.depthTest = false;
  bones.material.depthWrite = false;
  bones.renderOrder = 9;
  bones.visible = false;
  scene.add(bones);
  const grid = new T.GridHelper(10, 50, 0xcc9661, 0x617378);
  scene.add(grid);
  await environment(renderer, scene, { intensity: 0.45 });
  scene.add(new T.HemisphereLight(0xffeee0, 0xabb7ce, 1.27));
  const key = new T.DirectionalLight(0xfff3db, 1.56);
  key.position.set(-1, 2, 2);
  scene.add(key);
  const rim = new T.DirectionalLight(0xf8e4cd, 1.48);
  rim.position.set(1, 1.4, -1.2);
  scene.add(rim);
  const render = () => renderer.render(scene, camera);
  const seek = $('#seek');
  seek.max = shot.frames - 1;
  let track,
    revision = 0;
  let frame = 0,
    view = 'Front',
    playing = false,
    anchor = 0,
    state;
  function focus() {
    if (view === 'Sorter') return new T.Vector3(2.27, 0.57, -0.28);
    if (view === 'Face')
      return actor.getObjectByName('Head').localToWorld(new T.Vector3(0, 0.106, 0.115));
    if (view === 'Paw')
      return actor
        .getObjectByName('PawL')
        .getWorldPosition(new T.Vector3())
        .add(new T.Vector3(0, 0.035, 0));
    return actor.position.clone().add(new T.Vector3(0, 0.79, 0));
  }
  function angle() {
    const source = {
      Sorter: [0.83, 0.85, 3.63],
      Front: [0, 0.08, 3.18],
      Side: [3.18, 0.08, 0],
      Back: [0, 0.08, -3.18],
      Paw: [0.46, 0.205, 0.69],
      Face: [0, 0.01, 0.95],
    }[view];
    orbit.target.copy(focus());
    camera.position
      .set(...source)
      .multiplyScalar(Math.max(1, 0.96 / camera.aspect))
      .add(orbit.target);
    orbit.update();
    render();
  }
  function pose(f) {
    frame = T.MathUtils.clamp(f, 0, shot.frames - 1);
    seek.value = frame;
    const seconds = (frame + offset) / fps,
      t = sim ? storyTime(seconds) : seconds;
    state = sim ? sim.motion(t, parts) : act(t);
    if (track) applyBell(track, state, t);
    face(state);
    tail(state);
    signal.position.copy(state.center);
    signal.quaternion.copy(state.spin);
    const target = focus();
    camera.position.add(target.clone().sub(orbit.target));
    orbit.target.copy(target);
    $('#clock').textContent = 'F' + frame + ' / ' + (shot.frames - 1);
    $('#state').textContent =
      (sim && t >= releaseTime
        ? 'Sorter · Rapier'
        : track
          ? 'Free bounce'
          : t >= catchTime
            ? 'In paw'
            : t >= impacts[0]
              ? 'Rebound'
              : 'Falling') +
      '  ·  ' +
      seconds.toFixed(3) +
      ' s  ·  ' +
      gpu.vendor.toUpperCase();
    render();
  }
  function play(on) {
    playing = on;
    $('#play').textContent = on ? 'Pause' : 'Play';
    anchor = performance.now() - (frame * 1000) / (fps * Number($('#speed').value));
  }
  function step(n) {
    play(false);
    pose(n);
  }
  async function simulateNow(event) {
    play(false);
    const id = ++revision;
    if (event.target.id !== 'mode') $('#mode').value = 'free';
    const free = $('#mode').value === 'free';
    $('#events').textContent = free ? 'Simulating…' : 'Calibrated motion';
    try {
      const next = free
        ? await freeBell(
            actor,
            act,
            {
              mode: 'free',
              speed: shot.physics?.speed ?? 1,
              gravity: Number($('#gravity').value),
              bounce: Number($('#bounce').value),
            },
            (shot.frames + offset) / fps,
          )
        : null;
      if (id !== revision) return;
      track = next;
      if (track) {
        const contacts = track.events.filter((e) => e.a === 'bell' || e.b === 'bell');
        $('#events').textContent =
          contacts
            .slice(0, 5)
            .map((e) => (e.a === 'bell' ? e.b : e.a) + ' ' + e.time.toFixed(2) + 's')
            .join(' · ') || 'No collisions';
      }
      pose(frame);
    } catch (err) {
      $('#error').textContent = err.message;
    }
  }
  for (const id of ['mode', 'gravity', 'bounce']) $('#' + id).onchange = simulateNow;

  function tick(time) {
    if (playing) {
      const next = Math.floor(((time - anchor) * fps * Number($('#speed').value)) / 1000) % shot.frames;
      if (frame !== next) pose(next);
    }
    requestAnimationFrame(tick);
  }
  const resize = () => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    angle();
  };
  pose(Math.ceil(catchTime * fps) - offset);
  resize();
  new ResizeObserver(resize).observe(canvas);
  orbit.addEventListener('change', render);
  for (const b of document.querySelectorAll('[data-view]'))
    b.onclick = () => {
      document.querySelector('[data-view][aria-pressed=true]').setAttribute('aria-pressed', 'false');
      b.setAttribute('aria-pressed', 'true');
      view = b.dataset.view;
      angle();
    };
  $('#bones').onclick = () => {
    bones.visible = !bones.visible;
    $('#bones').setAttribute('aria-pressed', String(bones.visible));
    render();
  };
  $('#play').onclick = () => play(!playing);
  $('#prev').onclick = () => step(frame - 1);
  $('#next').onclick = () => step(frame + 1);
  $('#speed').onchange = () => play(playing);
  seek.oninput = () => step(Number(seek.value));
  document.onkeydown = (e) => {
    if (e.target.tagName === 'SELECT') return;
    if (['ArrowRight', 'ArrowLeft'].includes(e.key)) {
      e.preventDefault();
      step(frame + (e.key === 'ArrowRight' ? 1 : -1));
    }
  };
  for (const [label, t] of markers) {
    const i = Math.ceil(t * fps) - offset;
    if (i < 0 || i >= shot.frames) continue;
    const b = document.createElement('button');
    b.textContent = label + ' · ' + i;
    b.onclick = () => {
      if (sim && ['Paddle', 'Spill', 'Landing'].includes(label)) $('[data-view=Sorter]').click();
      else if (sim && view === 'Sorter') $('[data-view=Front]').click();
      step(i);
    };
    $('#markers').append(b);
  }
  if (!sim && shot.physics?.mode === 'free') {
    for (const id of ['gravity', 'bounce'])
      if (shot.physics[id] !== undefined) {
        const select = $('#' + id),
          value = String(shot.physics[id]);
        select.add(new Option(value, value));
        select.value = value;
      }
    $('#mode').value = 'free';
    await simulateNow({ target: $('#mode') });
  }
  requestAnimationFrame(tick);
}
review().catch((error) => {
  $('#error').textContent = error.message;
  console.error(error);
});
