import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openingLook, sceneFile, want3d, LOOKS, STYLES } from '../public/assets/js/opening-3d-look.js';

test('each style has its own classic colours: burgundy envelope, green gift', () => {
  assert.equal(openingLook('envelope').paper, '#5a1828');
  assert.equal(openingLook('envelope').metal, '#b07a40');
  assert.equal(openingLook('gift').paper, '#1f5a3c');
  for (const s of STYLES) assert.ok(openingLook(s).paper, s);
});

test('a chosen colour wins over the classic one; unknown colours get the classic one', () => {
  assert.equal(openingLook('envelope', 'gold'), LOOKS.gold);
  assert.equal(openingLook('gift', 'red'), LOOKS.red);
  assert.equal(openingLook('gift', 'midnight'), LOOKS.midnight);
  for (const t of [undefined, '', 'nope', 'constructor', '__proto__', 'classic']) assert.equal(openingLook('gift', t), openingLook('gift'), String(t));
  assert.equal(openingLook('nope'), LOOKS.classic);
});

test('every look has every part as a colour', () => {
  for (const [name, l] of Object.entries(LOOKS)) {
    for (const k of ['paper', 'paperDark', 'wall', 'metal', 'metalLight', 'metalDark', 'lining', 'ink']) assert.match(l[k], /^#[0-9a-f]{6}$/, name + ' ' + k);
  }
});

test('only the five card styles can load a 3D scene', () => {
  assert.deepEqual([...STYLES].sort(), ['doors', 'envelope', 'gift', 'globe', 'tree']);
  for (const s of STYLES) assert.equal(sceneFile(s), './opening-3d-' + s + '.js');
  for (const bad of ['', '../x', 'gift/../x', 'constructor', '__proto__', 'toString', undefined, 'https://evil.example/x']) assert.equal(sceneFile(bad), null, String(bad));
});

test('3D plays only when nothing asks for the plain card', () => {
  const ok = { reduced: false, calm: false, framed: false, webgl: true };
  assert.equal(want3d(ok), true);
  assert.equal(want3d({ ...ok, reduced: true }), false);  // Less motion in the phone's settings
  assert.equal(want3d({ ...ok, calm: true }), false);     // Less motion on the card
  assert.equal(want3d({ ...ok, framed: true }), false);   // the card maker's live preview
  assert.equal(want3d({ ...ok, webgl: false }), false);   // phone without 3D
});

test('a 3D opening that arrives late is skipped, so the guest never sees the card swap under them', async () => {
  const { tooLate, LATE_MS } = await import('../public/assets/js/opening-3d-look.js');
  assert.equal(tooLate(1000, 1000 + LATE_MS - 1), false);
  assert.equal(tooLate(1000, 1000 + LATE_MS + 1), true);
  assert.ok(LATE_MS >= 4000 && LATE_MS <= 10000);
});

test('every style has its recorded 3D clip and tile picture for the card maker', async () => {
  const { existsSync, statSync } = await import('node:fs');
  for (const style of STYLES) {
    for (const file of [style + '.mp4', style + '.webp']) {
      const p = new URL('../public/assets/previews/' + file, import.meta.url);
      assert.ok(existsSync(p), file + ' is missing');
      assert.ok(statSync(p).size < 400 * 1024, file + ' is too big for a phone');
    }
  }
});

test('all five card pages load the same version of card-3d.js and opening-3d.js, so phones never mix old and new', async () => {
  const { readFileSync } = await import('node:fs');
  for (const file of ['card-3d', 'opening-3d']) {
    const tags = STYLES.map(s => readFileSync(new URL('../public/' + s + '.html', import.meta.url), 'utf8').match(new RegExp(file + '\\.js\\?v=\\d+'))?.[0]);
    assert.ok(tags[0], file + '.js has no ?v= version');
    assert.equal(new Set(tags).size, 1, tags.join(' '));
  }
});
