import { mkdirSync, writeFileSync } from 'node:fs';
import { studySheet } from './boards.mjs';

// A bounded coordinate search over actual rendered frames. Never edit the production plan.
export async function matchLight(browser, page, { shot, start }, dir, grab) {
  const trials = [];
  let best;
  const study = { ...shot.study, frames: [...new Set(shot.study.zones.map((z) => z.frame))] };
  async function evaluate(lighting) {
    const name = 'pass-' + trials.length,
      sub = dir + '/' + name;
    mkdirSync(sub);
    await page.evaluate(({ id, lighting }) => window.testLighting(id, lighting), {
      id: shot.id,
      lighting,
    });
    for (const frame of study.frames)
      writeFileSync(sub + '/' + shot.id + '-f' + frame + '.png', await grab(start + frame));
    const report = await studySheet(browser, sub, { ...shot, study });
    const error = report.reduce((sum, z) => sum + Math.abs(z.medianLumaDelta), 0) / report.length;
    const row = { name, lighting, error };
    if (!best || error < best.error) best = row;
    trials.push(row);
    console.log(name, 'mean absolute luma difference', error);
  }
  await evaluate(shot.lighting ?? {});
  for (const field of ['key', 'fill']) {
    const base = best.lighting,
      value = base[field] ?? 1;
    for (const delta of [-1, 1]) {
      const target = Math.max(0, Math.min(50, value + delta * Math.max(0.05, value * 0.13)));
      if (target !== value) await evaluate({ ...base, [field]: Number(target.toFixed(4)) });
    }
  }
  const result = { id: shot.id, frames: study.frames, baseline: trials[0].error, best, trials };
  writeFileSync(dir + '/proposal.json', JSON.stringify(result, null, 2));
  return result;
}
