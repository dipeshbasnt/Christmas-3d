// Regenerates the link-preview pictures (public/assets/og/*.jpg, 1200x630) from the real 3D openings, and the
// home-screen icon. Only needed after a design change.
// Needs Playwright (npm i -D playwright && npx playwright install chromium) and a running `npm run dev`.
// Usage: node scripts/make-og.mjs [http://localhost:8080]
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'))); }

const BASE = process.argv[2] || 'http://localhost:8080';
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/assets');

const SHOTS = [
  { name: 'gift', url: '/gift?to=you', title: 'A Christmas card is waiting for you', line: 'Tap to untie the ribbon and lift the lid' },
  { name: 'envelope', url: '/envelope?to=you', title: 'A Christmas card is waiting for you', line: 'Tap to break the wax seal' },
  { name: 'globe', url: '/globe?to=you', title: 'A Christmas card is waiting for you', line: 'Tap to shake the snow globe' },
  { name: 'tree', url: '/tree?to=you', title: 'A Christmas card is waiting for you', line: 'Tap the glowing ornament to open it' },
  { name: 'doors', url: '/doors?to=you', title: 'A Christmas card is waiting for you', line: 'Tap the doors to step inside' },
  { name: 'home', url: '/gift?to=you', title: 'Christmas cards that open like the real thing', line: 'Five ways to open a Christmas card' }
];

// Each picture: the style's real 3D object, closed and waiting, on the right; a short title on the left.
// The 3D is photographed on its own (640x630), then set into the 1200x630 picture with the text.
const COMPOSE = (shot, title, line) => `<!doctype html><html><head>
<link rel="stylesheet" href="${BASE}/assets/fonts/fonts.css">
<style>
  html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
  img { position: absolute; right: 0; top: 0; width: 640px; height: 630px;
    -webkit-mask-image: linear-gradient(to right, transparent, #000 22%); mask-image: linear-gradient(to right, transparent, #000 22%); }
  #ogText { position: absolute; left: 70px; top: 50%; transform: translateY(-50%); width: 520px; color: #f6efdf; font-family: Jost, sans-serif; }
  .star { width: 30px; height: 30px; margin-bottom: 22px; background: #d4a64a; clip-path: polygon(50% 0,62% 38%,100% 50%,62% 62%,50% 100%,38% 62%,0 50%,38% 38%); }
  h1 { margin: 0; font-family: 'Cormorant Garamond', serif; font-weight: 600; font-size: 64px; line-height: 1.02; }
  p { margin: 20px 0 0; font-size: 26px; color: #e8c77e; }
  small { display: block; margin-top: 44px; font-size: 18px; color: rgba(246,239,223,.7); }
</style></head><body>
<img src="${shot}" alt="">
<div id="ogText"><div class="star"></div><h1>${title}</h1><p>${line}</p><small>Rato Panda Digitals</small></div>
</body></html>`;

// No graphics card needed: the 3D is drawn in software, so this runs anywhere (slowly).
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const s of SHOTS) {
  // A fresh page each time: software 3D often stalls when one page opens several scenes in a row.
  const page = await browser.newPage({ viewport: { width: 640, height: 630 }, deviceScaleFactor: 1 });
  await page.goto(BASE + s.url, { timeout: 180000 });
  await page.waitForSelector('.open3d-layer.on', { timeout: 180000 });
  await page.addStyleTag({ content: '.open3d-hint, .corner, .corner-btn, #skip { display: none !important; } .open3d-layer canvas { outline: none !important; }' });
  await page.waitForTimeout(2500);
  const shot = 'data:image/png;base64,' + (await page.screenshot({ type: 'png', timeout: 180000 })).toString('base64');
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.setContent(COMPOSE(shot, s.title, s.line));
  // The background takes the 3D studio's own colour (its top-left corner), so the picture has no seam.
  await page.evaluate(async () => {
    const img = document.querySelector('img'); await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = 1; c.getContext('2d').drawImage(img, 0, 0, 1, 1, 0, 0, 1, 1);
    const [r, g, b] = c.getContext('2d').getImageData(0, 0, 1, 1).data;
    document.body.style.background = `rgb(${r},${g},${b})`;
    await document.fonts.ready;
  });
  await page.screenshot({ path: path.join(OUT, 'og', 'og-' + s.name + '.jpg'), type: 'jpeg', quality: 86 });
  console.log('og-' + s.name + '.jpg');
  await page.close();
}

// Home-screen icon (180x180) from the favicon.
const page = await browser.newPage({ viewport: { width: 180, height: 180 } });
await page.goto(BASE + '/404');
await page.setContent('<style>html,body{margin:0;background:#0f3b2e}</style><img src="' + BASE + '/assets/icons/favicon.svg" width="180" height="180">');
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(OUT, 'icons', 'apple-touch-icon.png') });
console.log('apple-touch-icon.png');
await browser.close();
