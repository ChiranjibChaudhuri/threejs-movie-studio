import { mkdirSync, writeFileSync } from 'node:fs';
import { studySheet } from './boards.mjs';

// A bounded coordinate search over actual rendered frames. Never edit the production plan.
export async function matchLight(browser, page, { shot, start }, dir, grab) {
  const mode = shot.daylight ? 'daylight' : 'lighting';
  const fields = mode === 'daylight' ? ['power', 'sky', 'exposure'] : ['key', 'fill', 'rim'];
  const defaults =
    mode === 'daylight'
      ? { power: 6.2, sky: 0.64, exposure: 1.35 }
      : { key: 1, fill: 1, rim: 1 };
  const trials = [];
  let best;
  const study = { ...shot.study, frames: [...new Set(shot.study.zones.map((z) => z.frame))] };
  async function evaluate(settings) {
    const name = 'pass-' + trials.length,
      sub = dir + '/' + name;
    mkdirSync(sub);
    await page.evaluate(({ id, settings, mode }) => window.testLighting(id, settings, mode), {
      id: shot.id,
      settings,
      mode,
    });
    for (const frame of study.frames)
      writeFileSync(sub + '/' + shot.id + '-f' + frame + '.png', await grab(start + frame));
    const report = await studySheet(browser, sub, { ...shot, study });
    const error = report.reduce((sum, z) => sum + Math.abs(z.medianLumaDelta), 0) / report.length;
    const row = { name, [mode]: settings, error };
    if (!best || error < best.error) best = row;
    trials.push(row);
    console.log(name, 'mean absolute luma difference', error);
  }
  await evaluate(shot[mode] ?? {});
  for (const field of fields) {
    const base = best[mode],
      value = base[field] ?? defaults[field];
    for (const delta of [-1, 1]) {
      const min = field === 'exposure' ? 0.05 : 0;
      const target = Math.max(min, Math.min(50, value + delta * Math.max(0.05, value * 0.13)));
      if (target !== value) await evaluate({ ...base, [field]: Number(target.toFixed(4)) });
    }
  }
  const result = { id: shot.id, mode, frames: study.frames, baseline: trials[0].error, best, trials };
  writeFileSync(dir + '/proposal.json', JSON.stringify(result, null, 2));
  return result;
}
