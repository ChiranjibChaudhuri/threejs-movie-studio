import * as T from 'three/webgpu';
import { WebGPUPathTracer } from 'three-gpu-pathtracer/webgpu';
import { timing } from './timeline.js';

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

// A single posed scene, with no accumulation shared across animation frames.
window.traceStill = async ({ shot, frame, samples }) => {
  const { film, width, height } = await (await fetch('/config.json')).json();
  const stage = await import('./stages/' + shot.stage + '.js');
  if (!stage.buildTrace)
    throw Error('Stage ' + shot.stage + ' must export buildTrace for a WebGPU proof');
  if (!navigator.gpu) throw Error('No WebGPU adapter available. Use regular boards.');
  const start = performance.now();
  const renderer = new T.WebGPURenderer();
  renderer.setSize(width, height);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  document.body.append(renderer.domElement);
  await bounded(renderer.init(), 'WebGPU initialization');
  if (!renderer.backend.isWebGPUBackend) throw Error('WebGPU unavailable. Use regular boards.');
  const device = renderer.backend.device;
  let fault;
  device.addEventListener('uncapturederror', (event) => {
    fault = event.error;
  });
  device.lost.then((info) => {
    fault = Error('WebGPU device lost: ' + info.message);
  });
  const { scene, camera } = await stage.buildTrace({
    renderer,
    width,
    height,
    seed: film.seed,
    ...timing(shot, frame, film.fps),
  });
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  const tracer = new WebGPUPathTracer(renderer);
  Object.assign(tracer, {
    renderDelay: 0,
    fadeDuration: 1,
    dynamicLowRes: false,
    minSamples: 0,
    maxSamples: samples,
    maxBounces: 3,
  });
  await bounded(tracer.setScene(scene, camera), 'Scene compilation');
  let counts,
    lastLog = 0,
    lastChange = performance.now(),
    previous = -1;
  do {
    if (fault) throw fault;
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
    }
    // Give compilation and asynchronous progress events an opportunity to finish.
    if (!counts.avg) await new Promise((resolve) => setTimeout(resolve, 20));
  } while (counts.min < samples);
  tracer.renderSample();
  await bounded(device.queue.onSubmittedWorkDone(), 'Final image');
  if (fault) throw fault;
  return {
    vendor: device.adapterInfo?.vendor,
    minimum: counts.min,
    elapsedSeconds: (performance.now() - start) / 1000,
  };
};
