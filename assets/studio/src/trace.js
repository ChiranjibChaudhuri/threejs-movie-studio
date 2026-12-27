import * as T from 'three/webgpu';
import { WebGPUPathTracer } from 'three-gpu-pathtracer/webgpu';
import { traceBounds } from './shared/trace-bounds.js';
import { timing } from './timeline.js';
import { webgpuIdentity, verifyGpu, traceLimits } from './shared/gpu.js';

async function bounded(work, operation) {
  let timer;
  try {
    return await Promise.race([
      work,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(Error(operation + ' timed out after two minutes. Try a smaller proof.')),
          120000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// Keep the device and compiled renderer for a sequence. Each pose gets a rebuilt BVH.
async function openSession(shot, samples, grid) {
  const { film, width, height, policy } = await (await fetch('/config.json')).json();
  const stage = await import('./stages/' + shot.stage + '.js');
  if (!stage.buildTrace)
    throw Error('Stage ' + shot.stage + ' must export buildTrace for a WebGPU proof');
  if (!navigator.gpu) throw Error('No WebGPU adapter available. Use regular boards.');
  const powerPreference = policy.powerPreference;
  const adapter = await bounded(
    navigator.gpu.requestAdapter({ powerPreference }),
    'WebGPU adapter',
  );
  if (!adapter) throw Error('WebGPU adapter unavailable');
  const renderer = new T.WebGPURenderer({
    powerPreference,
    requiredLimits: traceLimits(adapter.limits),
  });
  renderer.setSize(grid.w, grid.h);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  document.body.append(renderer.domElement);
  await bounded(renderer.init(), 'WebGPU initialization');
  if (!renderer.backend.isWebGPUBackend) throw Error('WebGPU unavailable. Use regular boards.');
  const device = renderer.backend.device;
  const gpu = verifyGpu(webgpuIdentity(device.adapterInfo), policy);
  gpu.bindingBytes = device.limits.maxStorageBufferBindingSize;
  let fault;
  device.addEventListener('uncapturederror', (event) => {
    fault = new Error('WebGPU ' + event.error.message);
  });
  device.lost.then((info) => {
    fault = Error('WebGPU device lost: ' + info.message);
  });
  const tracer = new WebGPUPathTracer(renderer);
  Object.assign(tracer, {
    renderDelay: 0,
    fadeDuration: 1,
    dynamicLowRes: false,
    minSamples: 0,
    maxSamples: samples,
    maxBounces: grid.bounces,
  });
  return {
    bounds: traceBounds(),
    renderer,
    tracer,
    device,
    gpu,
    stage,
    film,
    width,
    height,
    check() {
      if (fault) throw fault;
    },
  };
}
let session;
window.traceAdapter = async ({ shot, samples, grid }) => {
  session ??= await openSession(shot, samples, grid);
  return session.gpu;
};
window.traceStill = async ({ shot, frame, samples, grid, tile }) => {
  const start = performance.now();
  const warm = !!session;
  session ??= await openSession(shot, samples, grid);
  const { renderer, tracer, device, gpu, stage, film, width, height, check } = session;
  check();
  const args = { renderer, width, height, seed: film.seed, ...timing(shot, frame, film.fps) };
  const newFrame = session.frame !== frame;
  if (newFrame) {
    if (grid.side > 1) session.take?.camera.clearViewOffset();
    if (!session.take?.poseFrame) {
      session.take = await bounded(stage.buildTrace(args), 'Stage setup');
    } else session.take.poseFrame(args);
  }
  const { scene, camera } = session.take;
  if (grid.side > 1) {
    if (!camera.isPerspectiveCamera)
      throw Error('Use --tiles 1 for a custom or orthographic camera');
    camera.setViewOffset(
      width,
      height,
      (tile % grid.side) * grid.w,
      Math.floor(tile / grid.side) * grid.h,
      grid.w,
      grid.h,
    );
  }
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  if (newFrame) {
    session.bounds.refresh(scene);
    await bounded(tracer.setScene(scene, camera), 'Scene compilation');
    session.bounds.remember(scene);
    session.frame = frame;
  } else tracer.updateCamera();
  tracer.reset();
  const setupSeconds = (performance.now() - start) / 1000;
  let counts,
    lastLog = 0,
    lastChange = performance.now(),
    previous = -1;
  do {
    check();
    tracer.renderSample();
    await bounded(device.queue.onSubmittedWorkDone(), 'GPU work');
    counts = await bounded(tracer.getSampleCountsAsync(), 'Readback');
    if (!Number.isFinite(counts.avg) || !Number.isFinite(counts.min))
      throw Error('WebGPU returned invalid sample counts');
    if (counts.avg > previous) {
      previous = counts.avg;
      lastChange = performance.now();
    } else if (performance.now() - lastChange > 120000) {
      throw Error('No new WebGPU samples for two minutes. Try a smaller proof or regular boards.');
    }
    if (performance.now() - lastLog > 10000) {
      console.info('Tracing ' + counts.min + ' / ' + samples + ' minimum samples per pixel');
      lastLog = performance.now();
      if (counts.avg > 0 && counts.min < samples) await window.paceTrace?.();
    }
    // Give compilation and asynchronous progress events an opportunity to finish.
    if (!counts.avg) await new Promise((resolve) => setTimeout(resolve, 20));
  } while (counts.min < samples);
  tracer.renderSample();
  await bounded(device.queue.onSubmittedWorkDone(), 'Final image');
  check();
  return {
    gpu,
    vendor: gpu.vendor,
    setupSeconds,
    warm,
    reusable: !!session.take.poseFrame,
    minimum: counts.min,
    elapsedSeconds: (performance.now() - start) / 1000,
  };
};
