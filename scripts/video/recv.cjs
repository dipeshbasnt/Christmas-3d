// Frame-exact recorder: page time is paused and stepped 1/30 s per frame, so heavy 3D still gives smooth 30 fps.
// Needs the real GPU (ANGLE on EGL). Usage: node recv.cjs <scene> (scenes are listed in SCENES below)
const { chromium } = require(process.env.GROOT + '/playwright');
const fs = require('fs'), path = require('path');
const OUT = process.env.FRAMES || 'frames', FPS = 30, STEP = 1000 / FPS;
const Q = 'to=Priya&from=Aarav&layout=santa', SITE = 'http://localhost:8080';
const P = [405, 720, 2.6667], W = [1600, 900, 1.2]; // CSS size and scale: 1080x1920 and 1920x1080 pixels
const open = [[700, (p, w, h) => p.mouse.click(w / 2, h / 2)]];
const chat = [[900, async p => { const r = await p.locator('#b img').boundingBox();
  await p.evaluate(([x, y]) => { const t = document.getElementById('tap'); t.style.left = x + 'px'; t.style.top = y + 'px'; t.classList.add('on'); }, [r.x + r.width / 2, r.y + r.height / 2]); }]];
const maker = [[0, p => p.evaluate(() => { const r = document.getElementById('to').getBoundingClientRect(); window.scrollTo(0, scrollY + r.top - innerHeight * (innerWidth > innerHeight ? 0.36 : 0.62)); })],
  [400, p => p.locator('#to').click()], ...'Priya'.split('').map((c, i) => [700 + i * 180, p => p.keyboard.type(c)]),
  [2100, p => p.locator('[data-layout="santa"]').click()]];
const SCENES = {
  chatP: [P, 'file://' + path.join(__dirname, 'chat.html'), 2, chat],
  guestP: [P, `${SITE}/doors?${Q}`, 10, open, true], guestW: [W, `${SITE}/doors?${Q}`, 10, open, true],
  makerP: [P, `${SITE}/`, 4.5, maker], makerW: [W, `${SITE}/`, 4.5, maker],
};
(async () => {
  const name = process.argv[2], [[w, h, dpr], url, secs, events, paid] = SCENES[name];
  const b = await chromium.launch({ headless: true, args: ['--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=gl-egl', '--force-device-scale-factor=' + dpr] });
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  const p = await ctx.newPage();
  p.on('pageerror', e => console.log('PAGEERROR', e.message));
  // A paid card shows no "Preview" ribbon; hide it so the demo looks like a real sent card.
  if (paid) await p.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.rp-ribbon{display:none!important}'; document.head.append(s); }));
  await p.clock.install();
  await p.goto(url, { waitUntil: 'load' });
  await p.waitForTimeout(2500);
  await p.clock.pauseAt(await p.evaluate(() => Date.now()) + 1000);
  const dir = path.join(OUT, name); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const n = Math.round(secs * FPS);
  for (let i = 0; i < n; i++) {
    for (const [at, fn] of events || []) if (Math.round(at / STEP) === i) await fn(p, w, h);
    await p.clock.runFor(STEP);
    await p.evaluate(T => { for (const a of document.getAnimations()) { if (a.__s === undefined) { a.__s = T; a.pause(); } try { a.currentTime = T - a.__s; } catch (e) {} } }, (i + 1) * STEP);
    await p.screenshot({ path: `${dir}/${String(i).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 90, caret: 'initial' });
  }
  console.log(name, n, 'frames'); await b.close();
})();
