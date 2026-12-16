// Logo and end-frame overlays as PNGs. Colours 60-30-10: velvet red #6b1222, cream #fbf3e0, gold #d4a64a.
const { chromium } = require(process.env.GROOT + '/playwright');
const fs = require('fs'), path = require('path');
const OUT = process.env.OV || 'ov';
const STAR = 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(__dirname, '../../public/assets/icons/favicon.svg')).toString('base64');
const css = `*{margin:0;box-sizing:border-box}html,body{background:transparent}body{position:relative;font-family:'Noto Serif','Noto Serif Devanagari',serif;color:#fbf3e0}
.logo{position:absolute;display:flex;align-items:center;gap:14px;padding:12px 26px 12px 16px;border-radius:999px;background:rgba(107,18,34,.92);
 border:2px solid #d4a64a;font:600 34px/1 'Noto Sans',sans-serif;white-space:nowrap}.logo img{width:44px;height:44px;border-radius:10px}
.end{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:44px;text-align:center;
 background:radial-gradient(120% 80% at 50% 35%,#8a1a2e 0%,#6b1222 55%,#4a0c18 100%)}
.end h2{font-weight:700;line-height:1.2}.pill{font:600 var(--u)/1 'Noto Sans',sans-serif;padding:24px 56px;border-radius:999px;background:#fbf3e0;color:#6b1222;border:3px solid #d4a64a}`;
const end = (h2, u, s) => `<div class="end"><img src="${STAR}" style="width:${s}px;height:${s}px"><h2 style="font-size:${h2}px">Rato Panda Digitals</h2><div class="pill" style="--u:${u}px">Link in bio</div></div>`;
const jobs = [
  ['logoP', 1080, 1920, `<div class="logo" style="top:300px;left:50%;transform:translateX(-50%)"><img src="${STAR}">Rato Panda Digitals</div>`],
  ['logoW', 1920, 1080, `<div class="logo" style="top:40px;left:60px;font-size:28px"><img src="${STAR}" style="width:36px;height:36px">Rato Panda Digitals</div>`],
  ['endP', 1080, 1920, end(96, 56, 130)], ['endW', 1920, 1080, end(96, 52, 120)],
];
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); const b = await chromium.launch();
  for (const [f, w, h, html] of jobs) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    await p.setContent(`<style>${css}</style>${html}`); await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: `${OUT}/${f}.png`, omitBackground: true }); await p.close();
  }
  await b.close(); console.log('overlays', jobs.length);
})();
