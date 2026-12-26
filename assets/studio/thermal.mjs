import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout as wait } from 'node:timers/promises';

const query = promisify(execFile);

export function thermalReading(text) {
  const rows = text.trim().split(/\r?\n/);
  // Do not attribute an unrelated card's readings to the selected device.
  if (rows.length !== 1) return null;
  const [temperature, sw, hw] = rows[0].split(',').map((field) => field.trim());
  if (!/^\d+$/.test(temperature) || !sw || !hw) return null;
  const active = sw === 'Active' || hw === 'Active';
  const supported = sw === 'Not Active' && hw === 'Not Active';
  return { celsius: Number(temperature), throttled: active ? true : supported ? false : null };
}
async function readDriver() {
  const { stdout } = await query(
    'nvidia-smi',
    [
      '--query-gpu=temperature.gpu,clocks_event_reasons.sw_thermal_slowdown,clocks_event_reasons.hw_thermal_slowdown',
      '--format=csv,noheader,nounits',
    ],
    { windowsHide: true, timeout: 3000 },
  );
  return thermalReading(stdout);
}

// Read driver flags instead of guessing thermal limits. One bounded rest per positive poll.
// Telemetry is optional, unavailable drivers and multiple cards never block a render.
export function thermalMonitor(read = readDriver, sleep = wait, warn = console.warn) {
  const summary = { samples: 0, peakCelsius: null, throttledSamples: 0, pauseMs: 0 };
  let pending,
    rest = false,
    timer;
  async function poll() {
    if (pending) return pending;
    pending = Promise.resolve()
      .then(read)
      .then((result) => {
        if (!result) {
          clearInterval(timer);
          return;
        }
        summary.samples++;
        summary.peakCelsius = Math.max(summary.peakCelsius ?? 0, result.celsius);
        rest = result.throttled === true;
        if (rest) {
          summary.throttledSamples++;
          if (summary.throttledSamples === 1)
            warn(
              'NVIDIA reports thermal slowdown at ' + result.celsius + ' C. Pacing subsequent frames.',
            );
        }
      })
      .catch(() => clearInterval(timer))
      .finally(() => {
        pending = null;
      });
    return pending;
  }
  timer = setInterval(poll, 5000);
  timer.unref();
  poll();
  return {
    async beforeFrame() {
      if (!rest) return;
      rest = false;
      summary.pauseMs += 1500;
      await sleep(1500);
    },
    async snapshot() {
      await pending;
      return summary.samples ? { ...summary } : undefined;
    },
    close() {
      clearInterval(timer);
    },
  };
}
