import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findRedisEnv, memoryStore, cleanCard, createCard, readCard, updateCard, handleCardsApi, renderShortCard, isCardId } from '../lib/cards.js';

const card = { design: 'envelope', params: 'to=Sarah&from=Anna&msg=Christmas+Eve+dinner&date=2026-12-24&time=19:00' };
const page = html => new Response(html, { headers: { 'Content-Type': 'text/html', 'Content-Security-Policy': "default-src 'self'" } });
const PAGE = '<html><head><title>x</title><!--og:start--><meta property="og:title" content="generic"><!--og:end--></head><body></body></html>';

test('cleans card details and drops anything unknown', () => {
  const c = cleanCard({ design: 'gift', params: 'to=  Sam &msg=Hi&evil=1&photo=http://x.com/a.jpg&wa=+60 12-345 6789&theme=red&date=2026-12-24' });
  assert.equal(c.design, 'gift');
  assert.equal(c.params, 'to=Sam&msg=Hi&wa=60123456789&theme=red&date=2026-12-24'); // no http photo, no unknown keys
  assert.equal(cleanCard({ design: 'gift', params: 'msg=Hi' }).error, 'Add a name first.');
  assert.ok(cleanCard({ design: 'poster', params: 'to=Sam' }).error);
});

test('creates a card with a short id and reads it back', async () => {
  const store = memoryStore();
  const r = await createCard(store, card, '1.2.3.4');
  assert.equal(r.status, 201);
  assert.ok(isCardId(r.id), r.id);
  assert.ok(r.key.length >= 30);
  const back = await readCard(store, r.id);
  assert.equal(back.design, 'envelope');
  assert.match(back.params, /to=Sarah/);
  assert.ok(!JSON.stringify(back).includes(r.key), 'the edit key itself is never stored');
});

test('only the edit key can change a card', async () => {
  const store = memoryStore();
  const r = await createCard(store, card, 'ip');
  const wrong = await updateCard(store, r.id, 'not-the-key', { design: 'globe', params: 'to=Mallory' }, 'ip');
  assert.equal(wrong.status, 403);
  const ok = await updateCard(store, r.id, r.key, { design: 'globe', params: 'to=Sarah&msg=Dinner+moved+to+8pm' }, 'ip');
  assert.equal(ok.status, 200);
  const back = await readCard(store, r.id);
  assert.equal(back.design, 'globe');
  assert.match(back.params, /8pm/);
});

test('limits how many cards one visitor can create in an hour', async () => {
  const store = memoryStore();
  let last;
  for (let i = 0; i < 21; i++) last = await createCard(store, card, '9.9.9.9');
  assert.equal(last.status, 429);
  assert.equal((await createCard(store, card, '8.8.8.8')).status, 201, 'other visitors are not affected');
});

test('API: reports whether short links are set up', async () => {
  assert.equal((await handleCardsApi(new Request('https://x.test/api/cards'), null)).status, 503);
  const res = await handleCardsApi(new Request('https://x.test/api/cards'), memoryStore());
  assert.deepEqual(await res.json(), { enabled: true });
});

test('API: create, load and save a card', async () => {
  const store = memoryStore();
  const post = await handleCardsApi(new Request('https://x.test/api/cards', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(card)
  }), store, 'ip');
  assert.equal(post.status, 201);
  const made = await post.json();
  assert.equal(made.url, 'https://x.test/c/' + made.id);

  const got = await (await handleCardsApi(new Request('https://x.test/api/cards?id=' + made.id), store)).json();
  assert.equal(got.design, 'envelope');
  assert.equal(got.key, undefined);

  const put = await handleCardsApi(new Request('https://x.test/api/cards?id=' + made.id, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...card, key: made.key, params: 'to=Sarah&msg=New' })
  }), store, 'ip');
  assert.equal(put.status, 200);
  assert.equal((await put.json()).key, undefined, 'the key is only handed out once');
});

test('short address shows the card with its own preview, safely', async () => {
  const store = memoryStore();
  const r = await createCard(store, { design: 'gift', params: 'to=' + encodeURIComponent('</script><script>alert(1)</script>') + '&from=Anna' }, 'ip');
  const res = await renderShortCard(new Request('https://x.test/c/' + r.id), store, async path => {
    assert.equal(path, '/gift');
    return page(PAGE);
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Security-Policy'), "default-src 'self'", 'keeps security headers');
  const html = await res.text();
  assert.ok(html.includes('window.RATO_CARD = '));
  assert.ok(!html.includes('<script>alert(1)'), 'names cannot break out of the page');
  assert.ok(html.includes('og:url" content="https://x.test/c/' + r.id + '"'));
  assert.ok(html.includes('sent you a Christmas card'));
});

test('unknown short address shows the friendly 404 page', async () => {
  const res = await renderShortCard(new Request('https://x.test/c/zzzzzzz'), memoryStore(), async path => page('not found: ' + path));
  assert.equal(res.status, 404);
  assert.equal(await res.text(), 'not found: /404');
});

test('finds the database settings under any prefix', () => {
  const all = { STORAGE_KV_REST_API_URL: 'https://x.upstash.io', STORAGE_KV_REST_API_TOKEN: 't', OTHER: '1' };
  assert.deepEqual(findRedisEnv(n => all[n], all), { url: 'https://x.upstash.io', token: 't' });
  const plain = { KV_REST_API_URL: 'https://y', KV_REST_API_TOKEN: 'u' };
  assert.deepEqual(findRedisEnv(n => plain[n]), { url: 'https://y', token: 'u' });
  assert.equal(findRedisEnv(() => undefined, {}), null);
});
