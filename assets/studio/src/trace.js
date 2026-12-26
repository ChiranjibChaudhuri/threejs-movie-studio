import * as T from 'three/webgpu';
import { WebGPUPathTracer } from 'three-gpu-pathtracer/webgpu';
import { timing } from './timeline.js';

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
  await renderer.init();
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
  await tracer.setScene(scene, camera);
  let counts,
    lastLog = 0,
    lastChange = performance.now(),
    previous = -1;
  do {
    if (fault) throw fault;
    tracer.renderSample();
    await device.queue.onSubmittedWorkDone();
    counts = await tracer.getSampleCountsAsync();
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
  await device.queue.onSubmittedWorkDone();
  if (fault) throw fault;
  return {
    vendor: device.adapterInfo?.vendor,
    minimum: counts.min,
    elapsedSeconds: (performance.now() - start) / 1000,
  };
};
