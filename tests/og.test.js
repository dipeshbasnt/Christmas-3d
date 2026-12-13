import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildMeta, injectMeta, styleForPath } from '../lib/og.js';

const page = name => fs.readFileSync(new URL('../public/' + name, import.meta.url), 'utf8');

test('works out the card style from the address', () => {
  assert.equal(styleForPath('/gift'), 'gift');
  assert.equal(styleForPath('/gift.html'), 'gift');
  assert.equal(styleForPath('/envelope'), 'envelope');
  assert.equal(styleForPath('/globe/'), 'globe');
  assert.equal(styleForPath('/tree.html'), 'tree');
  assert.equal(styleForPath('/doors'), 'doors');
  assert.equal(styleForPath('/'), 'home');
  assert.equal(styleForPath('/assets/js/qr.js'), null);
});

test('greeting preview names both people', () => {
  const m = buildMeta('https://cards.example/gift?to=Sarah&from=Anna&msg=Merry+Christmas');
  assert.equal(m.title, 'Sarah, Anna sent you a Christmas card');
  assert.equal(m.image, 'https://cards.example/assets/og/og-gift.jpg');
});

test('invitation preview says who it is for and from, but keeps the event a surprise', () => {
  const m = buildMeta('https://cards.example/envelope?to=Sarah&from=Anna&msg=Christmas+Eve+dinner&date=2026-12-24');
  assert.equal(m.title, "Sarah, you're invited");
  assert.equal(m.description, 'From Anna. Tap to open your invitation.');
  assert.ok(!JSON.stringify(m).includes('Christmas Eve dinner'));
});

test('no names gives the generic preview', () => {
  assert.equal(buildMeta('https://cards.example/globe').title, 'You have a Christmas card');
});

test('names cannot break out of the tags', () => {
  const url = 'https://cards.example/gift?to=' + encodeURIComponent('"><script>alert(1)</script>') + '&from=' + encodeURIComponent("O'Neil & co");
  const html = injectMeta(page('gift.html'), buildMeta(url));
  assert.ok(!html.includes('<script>alert(1)'));
  assert.ok(html.includes('O&#39;Neil &amp; co'));
});

test('every page carries a preview block that can be replaced', () => {
  for (const name of ['index.html', 'gift.html', 'envelope.html', 'globe.html', 'tree.html', 'doors.html', 'pending.html']) {
    const html = page(name);
    assert.ok(html.includes('<!--og:start-->') && html.includes('<!--og:end-->'), name);
    const out = injectMeta(html, buildMeta('https://cards.example/' + name.replace('.html', '').replace('index', '') + '?to=Sam&from=Mum'));
    assert.equal((out.match(/property="og:title"/g) || []).length, 1, name);
  }
  const out = injectMeta(page('gift.html'), buildMeta('https://cards.example/gift?to=Sam&from=Mum'));
  assert.ok(out.includes('<title>Sam, Mum sent you a Christmas card</title>'));
});

test('preview images exist', () => {
  for (const s of ['home', 'gift', 'envelope', 'globe', 'tree', 'doors']) {
    const f = new URL('../public/assets/og/og-' + s + '.jpg', import.meta.url);
    assert.ok(fs.existsSync(f), s);
    assert.ok(fs.statSync(f).size < 300 * 1024, s + ' under 300 KB for WhatsApp');
  }
});

test('Netlify and Vercel settings agree', () => {
  const vercel = JSON.parse(fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const toml = fs.readFileSync(new URL('../netlify.toml', import.meta.url), 'utf8');
  for (const r of vercel.redirects) {
    assert.ok(toml.includes('from = "' + r.source + '"\n  to = "' + r.destination + '"'), 'redirect ' + r.source);
  }
  for (const h of vercel.headers[0].headers) {
    assert.ok(toml.includes(h.key + ' = "' + h.value + '"'), 'header ' + h.key);
  }
  // Private pages and payment answers: never framed, never cached, never indexed, on both hosts.
  const priv = vercel.headers.find(h => h.source === '/(admin|pending|api/admin|api/orders)');
  assert.ok(priv, 'vercel private headers');
  for (const path of ['/admin', '/pending', '/api/admin', '/api/orders']) {
    const block = toml.split('[[headers]]').find(b => b.includes('for = "' + path + '"\n'));
    assert.ok(block, 'netlify block for ' + path);
    for (const h of priv.headers) assert.ok(block.includes(h.key + ' = "' + h.value + '"'), path + ' ' + h.key);
  }
});
