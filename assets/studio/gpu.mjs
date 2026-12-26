import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { gpuPolicy, verifyGpu } from './src/shared/gpu.js';

// Probe a real frame before committing a whole edit to a hardware codec.
export function selectEncoder(requested = 'auto', gpu, width, height, fps) {
  const cpu = ['-c:v', 'libx264', '-preset', 'fast', '-crf', '16'];
  if (requested === 'x264' || (requested === 'auto' && gpu.vendor !== 'nvidia')) return cpu;
  const nv = ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '17', '-b:v', '0'];
  try {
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
        ...nv,
        '-pix_fmt',
        'yuv420p',
        '-f',
        'null',
        '-',
      ],
      { stdio: 'pipe', windowsHide: true, timeout: 15000 },
    );
    return nv;
  } catch (error) {
    if (requested === 'nvenc')
      throw Error('NVIDIA encoding unavailable: ' + String(error.stderr || error.message));
    console.warn('NVENC probe failed. Using libx264 for video encoding.');
    return cpu;
  }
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
