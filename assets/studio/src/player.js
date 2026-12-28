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
const { cuts, subs, graphics, frames, tracks } = timeline(film);
const canvas = $('#view') ?? $('canvas');
const renderer = new T.WebGLRenderer({
  canvas,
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

const gfxCanvas = $('#gfx');
if (gfxCanvas) {
  gfxCanvas.width = width;
  gfxCanvas.height = height;
}
function drawGraphics(index) {
  if (!gfxCanvas) return false;
  const ctx = gfxCanvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  const active = graphics.filter((g) => index >= g.start && index < g.end);
  if (!active.length) return false;
  for (const g of active) {
    const fadeIn = Math.min(1, (index - g.start + 0.5) / Math.min(8, Math.max(1, g.end - g.start)));
    const fadeOut = Math.min(1, (g.end - index - 0.5) / Math.min(8, Math.max(1, g.end - g.start)));
    const alpha = Math.max(0, Math.min(fadeIn, fadeOut));
    ctx.save();
    ctx.globalAlpha = alpha;
    const padX = width * (g.margin ?? 0.08);
    if (g.type === 'card' && g.background) {
      ctx.fillStyle = g.background;
      ctx.fillRect(0, 0, width, height);
    }
    const fontSize = Math.round(height * (g.type === 'lowerThird' ? 0.046 : 0.075));
    ctx.fillStyle = g.color ?? '#f6f1e4';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = Math.round(fontSize * 0.2);
    ctx.font = `600 ${fontSize}px Georgia, serif`;
    if (g.type === 'lowerThird') {
      ctx.textAlign = 'left';
      const y = g.y !== undefined ? Math.round(height * g.y) : Math.round(height * 0.84);
      ctx.fillStyle = 'rgba(11,16,24,0.72)';
      ctx.fillRect(padX - 18, y - fontSize * 1.15, Math.min(width * 0.6, ctx.measureText(g.text).width + 36), fontSize * (g.subtext ? 2.15 : 1.45));
      ctx.fillStyle = g.color ?? '#f6f1e4';
      ctx.fillText(g.text, padX, y);
      if (g.subtext) {
        ctx.font = `400 ${Math.round(fontSize * 0.62)}px system-ui, sans-serif`;
        ctx.fillText(g.subtext, padX, y + Math.round(fontSize * 0.8));
      }
    } else {
      ctx.textAlign = g.align === 'left' ? 'left' : g.align === 'right' ? 'right' : 'center';
      const x = g.align === 'left' ? padX : g.align === 'right' ? width - padX : width / 2;
      const y = g.y !== undefined ? height * g.y : height * 0.48;
      ctx.fillText(g.text, x, y);
      if (g.subtext) {
        ctx.font = `400 ${Math.round(fontSize * 0.5)}px system-ui, sans-serif`;
        ctx.fillText(g.subtext, x, y + Math.round(fontSize * 0.95));
      }
    }
    ctx.restore();
  }
  return true;
}

let stage, stageName, lighting;
let shadingMode = 'beauty';
let orbit = null;
const originalMaterials = new WeakMap();
const unlitMaterials = new WeakMap();
const clayMat = new T.MeshStandardMaterial({ color: 0xbcb8b0, roughness: 0.78, metalness: 0 });
const wireMat = new T.MeshBasicMaterial({ color: 0xffd08b, wireframe: true });

function applyShading(mode) {
  shadingMode = mode;
  if (!stage?.scene) return;
  stage.scene.traverse((o) => {
    if (!o.isMesh) return;
    if (!originalMaterials.has(o)) originalMaterials.set(o, o.material);
    const orig = originalMaterials.get(o);
    if (mode === 'beauty') o.material = orig;
    else if (mode === 'clay') o.material = clayMat;
    else if (mode === 'wireframe') o.material = wireMat;
    else if (mode === 'unlit') {
      let unlit = unlitMaterials.get(o);
      if (!unlit) {
        const m = Array.isArray(orig) ? orig[0] : orig;
        unlit = new T.MeshBasicMaterial({ color: m?.color ?? 0xffffff, map: m?.map ?? null });
        unlitMaterials.set(o, unlit);
      }
      o.material = unlit;
    }
  });
}

function exitOrbit() {
  if (!orbit) return;
  orbit.controls.dispose();
  orbit = null;
  const btn = $('#toggleOrbit');
  if (btn) btn.ariaPressed = 'false';
}

async function drawShot(absolute, cut) {
  const { shot } = cut;
  const nextLighting = JSON.stringify([
    shot.lighting,
    shot.daylight,
    shot.human,
    shot.physics,
    shot.physics ? shot.id : null,
  ]);
  if (stageName !== shot.stage || lighting !== nextLighting) {
    stage?.dispose?.();
    exitOrbit();
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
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
    if (shadingMode !== 'beauty') applyShading(shadingMode);
  }
  const frame = absolute - cut.start;
  const t0 = performance.now();
  await stage.draw(timing(shot, frame, film.fps));
  const ms = performance.now() - t0;
  if (window.failure) throw Error(window.failure);
  return { ...cut, ms };
}

// Capture each source independently for FFmpeg. Preview both sides of a dissolve.
let previousFrame;
async function draw(absolute, shotId) {
  const active = cuts.filter((c) => c.start <= absolute && absolute < c.end &&
    (shotId === undefined || c.shot.id === shotId));
  const incoming = active.at(-1);
  if (!incoming) throw Error('Frame outside shot: ' + absolute);
  const overlap = !capture && active.length === 2;
  if (overlap) {
    await drawShot(absolute, active[0]);
    previousFrame ??= Object.assign(document.createElement('canvas'), { width, height });
    previousFrame.getContext('2d').drawImage(canvas, 0, 0);
  }
  const result = await drawShot(absolute, incoming);
  drawGraphics(absolute);
  if (overlap && gfxCanvas) {
    const ctx = gfxCanvas.getContext('2d');
    const tr = incoming.shot.transition;
    const t = (absolute - incoming.start) / tr.frames;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    if (tr.type === 'fadeblack') {
      ctx.globalAlpha = 1 - Math.abs(2 * t - 1);
      ctx.fillStyle = 'black';
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = t < 0.5 ? 1 : 0;
    } else ctx.globalAlpha = 1 - t;
    ctx.drawImage(previousFrame, 0, 0);
    ctx.restore();
  }
  return result;
}

if (capture) {
  window.testLighting = (id, settings, mode = 'lighting') => {
    const cut = cuts.find((c) => c.shot.id === id);
    if (!cut) throw Error('Unknown shot ' + id);
    cut.shot[mode] = settings;
  };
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
  const compCanvas = document.createElement('canvas');
  compCanvas.width = width;
  compCanvas.height = height;
  window.captureFrame = async (index, shotId) => {
    await draw(index, shotId);
    if (!graphics.length || !gfxCanvas) return canvas.toDataURL('image/png').split(',')[1];
    const ctx = compCanvas.getContext('2d');
    ctx.drawImage(canvas, 0, 0);
    ctx.drawImage(gfxCanvas, 0, 0);
    return compCanvas.toDataURL('image/png').split(',')[1];
  };
  const rawBuffer = new Uint8Array(width * height * 4);
  window.captureRawFrame = async (index, token, shotId) => {
    await draw(index, shotId);
    const gl = renderer.getContext();
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, rawBuffer);
    const res = await fetch('/_frame?token=' + encodeURIComponent(token), {
      method: 'POST',
      body: rawBuffer,
    });
    return res.ok;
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
  const hud = $('#hud');
  if (hud) hud.hidden = false;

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
  let cursor = Number(sessionStorage.getItem('studio.cursor') ?? 0);
  if (!Number.isInteger(cursor) || cursor < 0 || cursor >= frames) cursor = 0;
  let playing = false,
    anchor = 0,
    lock = Promise.resolve();
  function show(i) {
    cursor = i;
    sessionStorage.setItem('studio.cursor', String(i));
    lock = lock
      .then(async () => {
        if (i !== cursor) return;
        const { shot, start, ms } = await draw(i);
        select.value = start;
        seek.value = i;
        const sec = Math.floor(i / film.fps);
        const tc =
          String(Math.floor(sec / 60)).padStart(2, '0') +
          ':' +
          String(sec % 60).padStart(2, '0') +
          ':' +
          String(i % film.fps).padStart(2, '0');
        $('#clock').textContent =
          tc +
          ' · ' +
          (i / film.fps).toFixed(2) +
          's / ' +
          (frames / film.fps).toFixed(2) +
          's · F' +
          i;
        $('#beat').textContent = shot.beat ?? '';
        const stats = $('#stats');
        if (stats) {
          let lensLabel = '';
          if (stage?.camera?.isPerspectiveCamera) {
            const aspect = stage.camera.aspect || width / height;
            const mm = Math.round(36 / (2 * aspect * Math.tan(T.MathUtils.degToRad(stage.camera.fov) / 2)));
            lensLabel = ' · ' + mm + 'mm';
          }
          stats.textContent =
            ms.toFixed(1) + ' ms · ' + renderer.info.render.calls + ' calls' + lensLabel;
        }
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
  function showAuthored(i) {
    exitOrbit();
    return show(i);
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
    exitOrbit();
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
    showAuthored(+e.target.value);
  };
  cc.onclick = () => {
    cc.ariaPressed = String(cc.ariaPressed !== 'true');
    show(cursor);
  };
  const toggleGuides = $('#toggleGuides');
  if (toggleGuides) {
    toggleGuides.onclick = () => {
      const on = toggleGuides.ariaPressed !== 'true';
      toggleGuides.ariaPressed = String(on);
      $('#guides').style.display = on ? 'block' : 'none';
    };
  }
  const shading = $('#shading');
  if (shading) {
    shading.onchange = () => {
      applyShading(shading.value);
      show(cursor);
    };
  }
  const refFile = $('#refFile');
  const refOverlay = $('#refOverlay');
  const refWipe = $('#refWipe');
  if (refFile && refOverlay && refWipe) {
    refFile.onchange = () => {
      const file = refFile.files?.[0];
      if (!file) return;
      refOverlay.src = URL.createObjectURL(file);
      refOverlay.style.display = 'block';
      refWipe.hidden = false;
      refOverlay.style.clipPath = `inset(0 ${100 - Number(refWipe.value)}% 0 0)`;
    };
    refWipe.oninput = () => {
      refOverlay.style.clipPath = `inset(0 ${100 - Number(refWipe.value)}% 0 0)`;
    };
  }
  const toggleOrbit = $('#toggleOrbit');
  if (toggleOrbit) {
    toggleOrbit.onclick = async () => {
      if (orbit) {
        exitOrbit();
        show(cursor);
        return;
      }
      if (!stage?.camera || !stage?.scene) return;
      pause();
      const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
      const controls = new OrbitControls(stage.camera, canvas);
      const fwd = stage.camera.getWorldDirection(new T.Vector3());
      const dist = stage.camera.focusDistance ?? 4;
      controls.target.copy(stage.camera.position).addScaledVector(fwd, dist);
      controls.update();
      const renderOrbit = () => renderer.render(stage.scene, stage.camera);
      controls.addEventListener('change', renderOrbit);
      orbit = { controls };
      toggleOrbit.ariaPressed = 'true';
      renderOrbit();
    };
  }
  const copyCam = $('#copyCam');
  if (copyCam) {
    copyCam.onclick = async () => {
      const cam = stage?.camera;
      if (!cam) return (copyCam.textContent = 'No camera');
      const fwd = cam.getWorldDirection(new T.Vector3());
      const target = orbit
        ? orbit.controls.target.toArray()
        : cam.position.clone().addScaledVector(fwd, cam.focusDistance ?? 4).toArray();
      const payload = JSON.stringify({
        position: cam.position.toArray().map((n) => +n.toFixed(4)),
        target: target.map((n) => +n.toFixed(4)),
        quaternion: cam.quaternion.toArray().map((n) => +n.toFixed(4)),
        fov: cam.fov ? +cam.fov.toFixed(3) : undefined,
        focus: cam.focusDistance ? +cam.focusDistance.toFixed(4) : undefined,
      });
      try {
        await navigator.clipboard.writeText(payload);
        copyCam.textContent = 'Copied';
      } catch {
        prompt('Camera JSON', payload);
      }
      setTimeout(() => (copyCam.textContent = 'Copy cam'), 1200);
    };
  }
  document.onkeydown = (e) => {
    if (e.target.matches('input,select,button')) return;
    if (e.key === ' ') {
      e.preventDefault();
      play.click();
    }
    if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      pause();
      showAuthored(T.MathUtils.clamp(cursor + (e.key === 'ArrowLeft' ? -1 : 1), 0, frames - 1));
    }
  };
  if (typeof EventSource === 'function') {
    const es = new EventSource('/_events');
    es.onmessage = () => location.reload();
  }
  await show(cursor);
  play.disabled = false;
}
