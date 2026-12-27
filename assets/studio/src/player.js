import * as T from 'three';
import { timeline, timing } from './timeline.js';
import { webglIdentity, verifyGpu } from './shared/gpu.js';

const $ = (s) => document.querySelector(s);
const fail = (error) => {
  $('#error').textContent = String(error?.stack ?? error);
  window.failure = String(error);
};
window.addEventListener('unhandledrejection', (e) => fail(e.reason));
window.addEventListener('error', (e) => fail(e.message));
const { film, width, height, capture, policy } = await (await fetch('/config.json')).json();
const { cuts, subs, frames, tracks } = timeline(film);
const renderer = new T.WebGLRenderer({
  canvas: $('canvas'),
  antialias: true,
  powerPreference: policy.powerPreference ?? 'default',
  preserveDrawingBuffer: capture,
});
window.studioGpu = verifyGpu(webglIdentity(renderer.getContext()), policy);
renderer.setSize(width, height, false);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
renderer.domElement.addEventListener('webglcontextlost', () => fail('WebGL context lost'));
let stage, stageName, lighting;
async function draw(absolute) {
  const cut = cuts.find((c) => absolute < c.end);
  const { shot } = cut;
  const nextLighting = JSON.stringify([
    shot.lighting,
    shot.daylight,
    shot.physics,
    shot.physics ? shot.id : null,
  ]);
  if (stageName !== shot.stage || lighting !== nextLighting) {
    stage?.dispose?.();
    const { build } = await import('./stages/' + shot.stage + '.js');
    stage = await build({
      renderer,
      width,
      height,
      seed: film.seed,
      fps: film.fps,
      lighting: shot.lighting,
      shot,
    });
    lighting = nextLighting;
    stageName = shot.stage;
  }
  const frame = absolute - cut.start;
  await stage.draw(timing(shot, frame, film.fps));
  if (window.failure) throw Error(window.failure);
  return cut;
}

if (capture) {
  window.testLighting = (id, settings) => {
    const cut = cuts.find((c) => c.shot.id === id);
    cut.shot.lighting = settings;
  };
  // Read the last accumulated frame before display mapping. No second scene evaluation.
  window.captureLinear = async () => {
    if (!stage?.linear) throw Error('This stage does not implement linear exposure export.');
    const bytes = await stage.linear();
    const blob = new Blob([bytes]);
    const reader = new FileReader();
    return new Promise((resolve, reject) => {
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  };
  window.captureFrame = async (index) => {
    await draw(index);
    return renderer.domElement.toDataURL('image/png').split(',')[1];
  };
} else {
  if (cuts.some(({ shot }) => ['express', 'dispatch'].includes(shot.stage))) {
    const link = document.createElement('a');
    link.href = '/src/rig.html';
    link.textContent = 'Rig review ↗';
    link.style.color = '#f7c97b';
    $('header').append(link);
  }
  if (cuts.some(({ shot }) => shot.stage === 'portrait')) {
    const link = document.createElement('a');
    link.href = '/src/character.html';
    link.textContent = 'Character Studio ↗';
    link.style.color = '#f7c97b';
    $('header').append(link);
  }
  const play = $('#play'),
    seek = $('#seek'),
    select = $('#shot'),
    cc = $('#cc');
  const sound = tracks.length ? new Audio('/mix.m4a') : null;
  $('h1').textContent = document.title = film.title;
  $('#info').textContent =
    width +
    ' × ' +
    height +
    '   /   ' +
    film.fps +
    ' FPS · ' +
    window.studioGpu.vendor.toUpperCase();
  cuts.forEach((c) => select.add(new Option(c.shot.id, c.start)));
  seek.max = frames - 1;
  let cursor = 0,
    playing = false,
    anchor = 0,
    lock = Promise.resolve();
  function show(i) {
    cursor = i;
    lock = lock
      .then(async () => {
        if (i !== cursor) return;
        const { shot, start } = await draw(i);
        select.value = start;
        seek.value = i;
        $('#clock').textContent =
          (i / film.fps).toFixed(2) + 's  /  ' + (frames / film.fps).toFixed(2) + 's   ·   F' + i;
        $('#beat').textContent = shot.beat ?? '';
        $('#sub').textContent =
          cc.ariaPressed === 'true'
            ? subs
                .filter((c) => i >= c.start && i < c.end)
                .map((c) => c.text)
                .join('\n')
            : '';
      })
      .catch((e) => {
        pause();
        fail(e);
      });
    return lock;
  }
  function pause() {
    playing = false;
    play.textContent = 'Play';
    sound?.pause();
  }
  function tick() {
    if (!playing) return;
    const t = sound ? sound.currentTime : (performance.now() - anchor) / 1000;
    const i = Math.floor(t * film.fps);
    if (i >= frames || sound?.ended) {
      pause();
      show(frames - 1);
      return;
    }
    if (i !== cursor) show(i);
    requestAnimationFrame(tick);
  }
  play.onclick = async () => {
    if (playing) return pause();
    if (cursor === frames - 1) await show(0);
    if (sound) {
      sound.currentTime = cursor / film.fps;
      await sound.play();
    }
    anchor = performance.now() - (1000 * cursor) / film.fps;
    playing = true;
    play.textContent = 'Pause';
    tick();
  };
  seek.oninput = select.onchange = (e) => {
    pause();
    show(+e.target.value);
  };
  cc.onclick = () => {
    cc.ariaPressed = String(cc.ariaPressed !== 'true');
    show(cursor);
  };
  document.onkeydown = (e) => {
    if (e.target.matches('input,select,button')) return;
    if (e.key === ' ') {
      e.preventDefault();
      play.click();
    }
    if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      pause();
      show(T.MathUtils.clamp(cursor + (e.key === 'ArrowLeft' ? -1 : 1), 0, frames - 1));
    }
  };
  await show(0);
  play.disabled = false;
}
