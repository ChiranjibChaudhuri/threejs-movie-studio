import {
  readFileSync,
  realpathSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  existsSync,
  renameSync,
  readdirSync,
} from 'node:fs';
import { resolve, sep } from 'node:path';

// A folder is a single snapshot. Never copy old guide sheets into a new review.
export async function publishBoards(name, build) {
  if (!/^[a-z0-9_-]+$/i.test(name)) throw Error('Invalid board name');
  const final = 'out/' + name;
  mkdirSync('out/cache', { recursive: true });
  const dir = mkdtempSync('out/cache/staging-');
  const metadata = await build(dir);
  writeFileSync(
    dir + '/manifest.json',
    JSON.stringify({ ...metadata, files: readdirSync(dir).sort() }, null, 2),
  );
  let archived;
  if (existsSync(final)) {
    if (!existsSync(final + '/manifest.json') && !existsSync(final + '/sheet-001.jpg'))
      throw Error('Choose a different board destination. Unrecognized folder ' + final);
    mkdirSync('out/history', { recursive: true });
    archived = 'out/history/' + name + '-' + dir.split('-').at(-1);
    renameSync(final, archived);
  }
  try {
    renameSync(dir, final);
  } catch (err) {
    if (archived && !existsSync(final)) renameSync(archived, final);
    throw err;
  }
  return final;
}

// Keep art direction outside the preview server. Read only a local, explicitly selected still.
export function studySource(shot) {
  const { reference, frames } = shot.study;
  if (typeof reference !== 'string' || !/^[a-z0-9 _.-]+\.(png|jpe?g|webp)$/i.test(reference))
    throw Error('Use a filename inside reference/ for ' + shot.id);
  if (
    !Array.isArray(frames) ||
    !frames.length ||
    frames.length > 6 ||
    frames.some((i) => !Number.isInteger(i) || i < 0 || i >= shot.frames)
  )
    throw Error('Choose one to six local study frames within ' + shot.id);
  const zones = shot.study.zones ?? [];
  const rect = (r) =>
    Array.isArray(r) &&
    r.length === 4 &&
    r.every(Number.isFinite) &&
    r[0] >= 0 &&
    r[1] >= 0 &&
    r[2] > 0 &&
    r[3] > 0 &&
    r[0] + r[2] <= 1 &&
    r[1] + r[3] <= 1;
  if (
    !Array.isArray(zones) ||
    zones.some((z) => !z?.name || !frames.includes(z.frame) || !rect(z.guide) || !rect(z.render))
  )
    throw Error('Study zones need a name, selected frame and two normalized rectangles for ' + shot.id);
  const base = realpathSync('reference');
  const path = realpathSync(resolve(base, reference));
  if (!path.startsWith(base + sep)) throw Error('Reference leaves project reference directory');
  return path;
}

export async function studySheet(browser, dir, shot) {
  const page = await browser.newPage({ viewport: { width: 1536, height: 1024 } });
  const image = (path) =>
    'data:image/' +
    path.split('.').pop().toLowerCase().replace(/^jpg$/, 'jpeg') +
    ';base64,' +
    readFileSync(path).toString('base64');
  try {
    const frames = shot.study.frames
      .map(
        (i) =>
          '<figure><img src="' +
          image(dir + '/' + shot.id + '-f' + i + '.png') +
          '"><figcaption>F' +
          i +
          '</figcaption></figure>',
      )
      .join('');
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>
      *{margin:0;box-sizing:border-box}main{background:#0e141b;color:#faf4e8;font:24px system-ui}
      header{padding:18px 26px}b{color:#ffd08b;font-weight:500}
      img{display:block;width:100%}article{display:flex;justify-content:center}
      figure{flex:1;max-width:55%}figure img{object-fit:cover;aspect-ratio:1}
      figcaption{padding:10px 20px 20px;color:#b8cdd9;font:21px monospace}
      </style><main><header><b>Art direction</b> &nbsp; / &nbsp; ${shot.id}</header>
      <img src="${image(studySource(shot))}">
      <header><b>Three.js render</b> &nbsp; / &nbsp; Center crops</header>
      <article>${frames}</article></main>`);
    await page.locator('main').screenshot({ path: dir + '/' + shot.id + '-study.jpg', quality: 95 });
    if (shot.study.zones?.length) {
      const report = await page.evaluate(({ zones, frames }) => {
        const images = [...document.images],
          canvas = document.createElement('canvas');
        canvas.width = canvas.height = 64;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        function stats(img, [x, y, w, h]) {
          ctx.clearRect(0, 0, 64, 64);
          ctx.drawImage(
            img,
            x * img.naturalWidth,
            y * img.naturalHeight,
            w * img.naturalWidth,
            h * img.naturalHeight,
            0,
            0,
            64,
            64,
          );
          const pixels = ctx.getImageData(0, 0, 64, 64).data,
            rgb = [0, 0, 0],
            luma = [];
          for (let i = 0; i < pixels.length; i += 4) {
            if (pixels[i + 3] !== 255) continue;
            for (let c = 0; c < 3; c++) rgb[c] += pixels[i + c];
            luma.push(0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]);
          }
          if (!luma.length) throw Error('No opaque pixels in study zone');
          luma.sort((a, b) => a - b);
          const [p10, p50, p90] = [0.1, 0.5, 0.9].map((t) =>
            Math.round(luma[Math.floor(t * luma.length)]),
          );
          return { rgb: rgb.map((v) => Math.round(v / luma.length)), p10, p50, p90 };
        }
        return zones.map((z) => {
          const guide = stats(images[0], z.guide),
            render = stats(images[frames.indexOf(z.frame) + 1], z.render);
          return {
            name: z.name,
            frame: z.frame,
            guide,
            render,
            medianLumaDelta: render.p50 - guide.p50,
          };
        });
      }, shot.study);
      writeFileSync(dir + '/' + shot.id + '-zones.json', JSON.stringify(report, null, 2));
      return report;
    }
  } finally {
    await page.close();
  }
}

// Render one portable review sheet per three shots, in edit order.
export async function sheets(browser, dir, film, cuts) {
  const escape = (s) =>
    String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const seconds = (frame) => (frame / film.fps).toFixed(2);
  const count = Math.ceil(cuts.length / 3);
  try {
    for (let i = 0; i < count; i++) {
      const rows = cuts.slice(i * 3, i * 3 + 3).map(({ shot, start, end }) => {
        const frames = ['in', 'mid', 'out'].map((label) => {
          const data = readFileSync(dir + '/' + shot.id + '-' + label + '.png').toString('base64');
          return '<img src="data:image/png;base64,' + data + '">';
        });
        return `<section><header><strong>${shot.id}</strong>
          <div>${escape(shot.beat ?? shot.stage)}</div>
          <small>${seconds(start)} – ${seconds(end)} s &nbsp; / &nbsp; ${shot.frames} FRAMES</small></header>
          <article>${frames.join('')}</article></section>`;
      });
      await page.setContent(`<!doctype html><meta charset="utf-8">
      <style>
        body{margin:0;background:#101520;color:#faf3e6;font:20px system-ui}
        main{padding:40px 48px 48px}header{display:flex;align-items:center;gap:24px}
        h1{font:52px Georgia;margin:0;overflow-wrap:anywhere}small,strong{font:17px monospace;letter-spacing:1px;white-space:nowrap}
        small{color:#adc0d6;margin-left:auto}strong{color:#ffcb78}
        section{border-top:1px solid #344354;padding-top:17px;margin-top:29px}
        article{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-top:15px}
        img{width:100%;border-radius:3px;display:block}
      </style>
      <main><header><h1>${escape(film.title)}</h1>
        <small>IN &nbsp; / &nbsp; MID &nbsp; / &nbsp; OUT &nbsp; · &nbsp; ${film.fps} FPS &nbsp; · &nbsp; ${i + 1} OF ${count}</small>
      </header>${rows.join('')}</main>`);
      await page
        .locator('main')
        .screenshot({ path: dir + '/sheet-' + String(i + 1).padStart(3, '0') + '.jpg', quality: 93 });
    }
  } finally {
    await page.close();
  }
}
