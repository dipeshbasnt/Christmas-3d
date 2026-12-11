// Regenerates the link-preview pictures (public/assets/og/*.jpg, 1200x630) and the
// home-screen icon from the real pages. Only needed after a design change.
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

// Puts the closed card on the right and a short title on the left.
const LAYOUT = (title, line) => `(() => {
  const css = document.createElement('style');
  css.textContent = \`
    .corner, .hint, .credit, #skip { display: none !important; }
    .stage { min-height: 630px !important; padding: 0 !important; justify-items: end; }
    .stage > div:first-child { margin-right: 110px; transform: scale(1.12); }
    .sky { top: 50px !important; }
    #ogText { position: fixed; left: 70px; top: 50%; transform: translateY(-50%); width: 520px; z-index: 9; color: #f6efdf; font-family: Jost, sans-serif; }
    #ogText .star { width: 30px; height: 30px; margin-bottom: 22px; background: #d4a64a; clip-path: polygon(50% 0,62% 38%,100% 50%,62% 62%,50% 100%,38% 62%,0 50%,38% 38%); }
    #ogText h1 { margin: 0; font-family: 'Cormorant Garamond', serif; font-weight: 600; font-size: 64px; line-height: 1.02; color: #f6efdf; }
    #ogText p { margin: 20px 0 0; font-size: 26px; color: #e8c77e; }
    #ogText small { display: block; margin-top: 44px; font-size: 18px; color: rgba(246,239,223,.7); }
  \`;
  document.head.appendChild(css);
  const d = document.createElement('div'); d.id = 'ogText';
  d.innerHTML = '<div class="star"></div><h1></h1><p></p><small>Rato Panda Digitals</small>';
  d.querySelector('h1').textContent = ${JSON.stringify(title)};
  d.querySelector('p').textContent = ${JSON.stringify(line)};
  document.body.appendChild(d);
})()`;

const browser = await chromium.launch({ args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=gl'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const s of SHOTS) {
  await page.goto(BASE + s.url);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(LAYOUT(s.title, s.line));
  await page.waitForTimeout(1800);
  await page.screenshot({ path: path.join(OUT, 'og', 'og-' + s.name + '.jpg'), type: 'jpeg', quality: 86 });
  console.log('og-' + s.name + '.jpg');
}

// Home-screen icon (180x180) from the favicon.
await page.setViewportSize({ width: 180, height: 180 });
await page.goto(BASE + '/404');
await page.setContent('<style>html,body{margin:0;background:#0f3b2e}</style><img src="' + BASE + '/assets/icons/favicon.svg" width="180" height="180">');
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(OUT, 'icons', 'apple-touch-icon.png') });
console.log('apple-touch-icon.png');
await browser.close();
