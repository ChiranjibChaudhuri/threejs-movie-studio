import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { gpuPolicy, verifyGpu } from './src/shared/gpu.js';

function probeEncoder(args, width, height, fps, pixFmt) {
  execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-nostdin',
      '-f',
      'lavfi',
      '-i',
      'color=size=' + width + 'x' + height + ':rate=' + fps,
      '-frames:v',
      '1',
      ...args,
      '-pix_fmt',
      pixFmt,
      '-f',
      'null',
      '-',
    ],
    { stdio: 'pipe', windowsHide: true, timeout: 15000 },
  );
}

// Return codec args + container/pixel format metadata for h264, hevc and prores.
export function encoderSpec(
  requested = 'auto',
  gpu = { vendor: 'cpu' },
  width = 1920,
  height = 1080,
  fps = 24,
  { codec = 'h264', bitDepth = 8 } = {},
) {
  if (!['h264', 'hevc', 'prores'].includes(codec))
    throw Error('Use --codec h264, hevc or prores');
  if (![8, 10].includes(bitDepth)) throw Error('Use --bit-depth 8 or 10');

  if (codec === 'prores') {
    const args = ['-c:v', 'prores_ks', '-profile:v', '3', '-vendor', 'apl0'];
    return { args, pixFmt: 'yuv422p10le', ext: '.mov', codec: 'prores' };
  }

  const pixFmt = bitDepth === 10 ? 'yuv420p10le' : 'yuv420p';
  if (codec === 'hevc') {
    const cpu = ['-c:v', 'libx265', '-preset', 'fast', '-crf', '18'];
    if (requested === 'x264' || (requested === 'auto' && gpu.vendor !== 'nvidia'))
      return { args: cpu, pixFmt, ext: '.mp4', codec: 'hevc' };
    const nv = ['-c:v', 'hevc_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '19', '-b:v', '0'];
    try {
      probeEncoder(nv, width, height, fps, pixFmt);
      return { args: nv, pixFmt, ext: '.mp4', codec: 'hevc' };
    } catch (error) {
      if (requested === 'nvenc')
        throw Error('NVIDIA HEVC encoding unavailable: ' + String(error.stderr || error.message));
      console.warn('HEVC NVENC probe failed. Using libx265 for video encoding.');
      return { args: cpu, pixFmt, ext: '.mp4', codec: 'hevc' };
    }
  }

  // H.264 default path (8-bit or 10-bit software; NVENC 8-bit).
  const cpu = ['-c:v', 'libx264', '-preset', 'fast', '-crf', '16'];
  if (bitDepth === 10 || requested === 'x264' || (requested === 'auto' && gpu.vendor !== 'nvidia')) {
    if (bitDepth === 10 && requested === 'nvenc')
      throw Error('10-bit H.264 NVENC is unsupported. Use --codec hevc --bit-depth 10 or --encoder x264.');
    return { args: cpu, pixFmt, ext: '.mp4', codec: 'h264' };
  }
  const nv = ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '17', '-b:v', '0'];
  try {
    probeEncoder(nv, width, height, fps, pixFmt);
    return { args: nv, pixFmt, ext: '.mp4', codec: 'h264' };
  } catch (error) {
    if (requested === 'nvenc')
      throw Error('NVIDIA encoding unavailable: ' + String(error.stderr || error.message));
    console.warn('NVENC probe failed. Using libx264 for video encoding.');
    return { args: cpu, pixFmt, ext: '.mp4', codec: 'h264' };
  }
}

// Probe a real frame before committing a whole edit to a hardware codec.
export function selectEncoder(requested = 'auto', gpu, width, height, fps, options) {
  return encoderSpec(requested, gpu, width, height, fps, options).args;
}

export function selectGpu(options) {
  if (options.software && options.gpu && options.gpu !== 'software')
    throw Error('Conflicting --gpu and --software');
  const mode = options.software ? 'software' : (options.gpu ?? 'auto');
  let hasNvidia = false;
  if (mode === 'auto' && process.platform === 'win32') {
    try {
      const inventory = execFileSync('nvidia-smi.exe', ['--query-gpu=name', '--format=csv,noheader'], {
        timeout: 4000,
        windowsHide: true,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      hasNvidia = /NVIDIA/i.test(inventory);
    } catch {
      /* Browser inventory and actual device checks also run after launch. */
    }
  }
  return gpuPolicy(mode, hasNvidia);
}
export async function launch(policy, headless = true) {
  const errors = [];
  for (const channel of ['chrome', 'msedge', undefined]) {
    try {
      const browser = await chromium.launch({ headless, args: policy.args, channel });
      let devices = [];
      try {
        const session = await browser.newBrowserCDPSession();
        const { gpu } = await session.send('SystemInfo.getInfo');
        devices = gpu.devices.map(({ vendorId, deviceString, driverVersion }) => ({
          vendorId,
          deviceString,
          driverVersion,
        }));
        await session.detach();
      } catch {
        /* Adapter strings from the rendering context remain authoritative. */
      }
      if (policy.mode === 'auto' && devices.some((g) => g.vendorId === 0x10de))
        policy.requireNvidia = true;
      const report = (identity) => {
        verifyGpu(identity, policy);
        const candidates = devices.filter(
          (g) => g.vendorId === { nvidia: 0x10de, intel: 0x8086, amd: 0x1002 }[identity.vendor],
        );
        const gpu = candidates.length === 1 ? candidates[0] : null;
        return {
          ...identity,
          model: gpu?.deviceString || identity.description || identity.renderer || identity.vendor,
          driver: gpu?.driverVersion,
          mode: policy.mode,
          browser: (channel ?? 'chromium') + ' ' + browser.version(),
        };
      };
      return { browser, report };
    } catch (e) {
      errors.push(e.message.split('\n')[0]);
    }
  }
  throw Error(errors.join('\n') + '\nInstall Chrome or run npx playwright-core install chromium');
}
export async function diagnose(page, url, policy, report) {
  await page.goto(url + '/gpu');
  const result = await page.evaluate(async (powerPreference) => {
    const { webglIdentity, webgpuIdentity } = await import('/src/shared/gpu.js');
    const gl = document.createElement('canvas').getContext('webgl2', { powerPreference });
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference });
    return { webgl: gl && webglIdentity(gl), webgpu: adapter ? webgpuIdentity(adapter.info) : null };
  }, policy.powerPreference);
  if (!result.webgl) throw Error('WebGL2 unavailable');
  const summary = {
    webgl: report(result.webgl),
    webgpu: policy.mode !== 'software' && result.webgpu ? report(result.webgpu) : null,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (policy.requireNvidia && !summary.webgpu) throw Error('A WebGPU adapter is unavailable.');
  return summary;
}
