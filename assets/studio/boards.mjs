import { readFileSync } from 'node:fs';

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
