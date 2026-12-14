import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findRedisEnv, memoryStore, allowedIn, cleanCard, createCard, readCard, updateCard, handleCardsApi, renderShortCard, isCardId, markPaid, newEditKey } from '../lib/cards.js';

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

  const got = await (await handleCardsApi(new Request('https://x.test/api/cards?id=' + made.id, { headers: { 'X-Card-Key': made.key } }), store)).json();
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

test('memory store keeps lists like Redis', async () => {
  const s = memoryStore();
  await s.lpush('l', 'a'); await s.lpush('l', 'b'); await s.lpush('l', 'a');
  assert.deepEqual(await s.lrange('l', 0, -1), ['a', 'b', 'a']);
  assert.equal(await s.lrem('l', 'a'), 2);
  assert.deepEqual(await s.lrange('l', 0, -1), ['b']);
  for (let i = 0; i < 5; i++) await s.lpush('l', 'x' + i);
  await s.ltrim('l', 0, 2);
  assert.equal((await s.lrange('l', 0, -1)).length, 3);
  await s.del('l');
  assert.deepEqual(await s.lrange('l', 0, -1), []);
});

test('allowedIn counts per visitor within its window', async () => {
  const s = memoryStore();
  for (let i = 0; i < 3; i++) assert.equal(await allowedIn(s, 'try', '1.1.1.1', 3, 900), true);
  assert.equal(await allowedIn(s, 'try', '1.1.1.1', 3, 900), false);
  assert.equal(await allowedIn(s, 'try', '2.2.2.2', 3, 900), true);
});

// Renders a short link and reports which page was used and what the page was told.
async function guestView(store, id, options) {
  let used = '';
  const res = await renderShortCard(new Request('https://x.test/c/' + id), store, async path => { used = path; return page(PAGE); }, options);
  const html = await res.text();
  const m = /window\.RATO_CARD = ("(?:[^"\\]|\\.)*");/.exec(html);
  const s = /window\.RATO_STATUS = "(\w+)"/.exec(html);
  return { status: res.status, used, params: m ? JSON.parse(m[1]) : null, mark: s ? s[1] : null, html };
}

test('new free card shows with the free mark', async () => {
  const store = memoryStore();
  const r = await createCard(store, { design: 'gift', params: 'to=Sam' }, 'ip');
  const v = await guestView(store, r.id);
  assert.equal(v.used, '/gift');
  assert.equal(v.mark, 'free');
});

test('unpaid greeting card shows the almost ready page', async () => {
  const store = memoryStore();
  const r = await createCard(store, { design: 'tree', params: 'to=Sam' }, 'ip');
  const v = await guestView(store, r.id);
  assert.equal(v.used, '/pending');
  assert.equal(v.status, 200);
  assert.equal(v.params, null, 'no card details on the waiting page');
});

test('paid card shows in full', async () => {
  const store = memoryStore();
  const r = await createCard(store, { design: 'tree', params: 'to=Sam' }, 'ip');
  assert.equal(await markPaid(store, r.id, 'greeting'), true);
  const v = await guestView(store, r.id);
  assert.equal(v.used, '/tree');
  assert.equal(v.mark, 'paid');
});

test('a free card edited into a paid style keeps showing the free version', async () => {
  const store = memoryStore();
  const r = await createCard(store, { design: 'gift', params: 'to=Sam' }, 'ip');
  await updateCard(store, r.id, r.key, { design: 'globe', params: 'to=Sam' }, 'ip');
  const v = await guestView(store, r.id);
  assert.equal(v.used, '/gift');
  assert.equal(v.mark, 'free');
});

test('old cards count as fully paid', async () => {
  const store = memoryStore();
  await store.set('card:abcdefg', JSON.stringify({ d: 'doors', p: 'to=Sam&date=2026-12-24', h: 'x', c: 1, u: 1 }));
  const v = await guestView(store, 'abcdefg');
  assert.equal(v.used, '/doors');
  assert.equal(v.mark, 'paid');
  assert.equal((await readCard(store, 'abcdefg')).paid, 'invite');
});

test('markPaid never lowers', async () => {
  const store = memoryStore();
  const r = await createCard(store, { design: 'tree', params: 'to=Sam' }, 'ip');
  await markPaid(store, r.id, 'invite');
  await markPaid(store, r.id, 'greeting');
  assert.equal((await readCard(store, r.id)).paid, 'invite');
  assert.equal(await markPaid(store, 'zzzzzzz', 'invite'), false);
});

test('new edit key replaces the old one', async () => {
  const store = memoryStore();
  const r = await createCard(store, { design: 'gift', params: 'to=Sam' }, 'ip');
  const k2 = await newEditKey(store, r.id);
  assert.ok(k2 && k2 !== r.key);
  assert.equal((await updateCard(store, r.id, r.key, { design: 'gift', params: 'to=Sue' }, 'ip')).status, 403);
  assert.equal((await updateCard(store, r.id, k2, { design: 'gift', params: 'to=Sue' }, 'ip')).status, 200);
  assert.equal(await newEditKey(store, 'zzzzzzz'), null);
});

test('reading a card back for editing needs its edit key', async () => {
  const store = memoryStore();
  const r = await createCard(store, { design: 'tree', params: 'to=Sam&wa=9779800000000' }, 'ip');
  const get = headers => handleCardsApi(new Request('https://x.test/api/cards?id=' + r.id, { headers }), store, 'ip');
  assert.equal((await get({})).status, 403);
  assert.equal((await get({ 'X-Card-Key': 'wrong' })).status, 403);
  const ok = await get({ 'X-Card-Key': r.key });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).params, 'to=Sam&wa=9779800000000');
});

test('premium colours are kept on every style, unknown ones dropped', () => {
  assert.equal(cleanCard({ design: 'tree', params: 'to=Sam&theme=rose' }).params, 'to=Sam&theme=rose');
  assert.equal(cleanCard({ design: 'tree', params: 'to=Sam&theme=red' }).params, 'to=Sam');
  assert.equal(cleanCard({ design: 'gift', params: 'to=Sam&theme=purple' }).params, 'to=Sam');
});

test('while payments are off, every card works free, and keeps working once payments are on', async () => {
  const store = memoryStore();
  const off = { payments: false };
  const r = await createCard(store, { design: 'tree', params: 'to=Sam&theme=gold' }, 'ip', off);
  const free = await guestView(store, r.id, off);
  assert.equal(free.used, '/tree');
  assert.equal(free.params, 'to=Sam&theme=gold');
  assert.equal(free.mark, 'paid'); // no "Make yours free" line on a premium style
  // Payments switched on later: the card made during the free time still opens.
  const later = await guestView(store, r.id);
  assert.equal(later.used, '/tree');
  assert.equal(later.params, 'to=Sam&theme=gold');
  // A change made after payments are on needs paying; guests keep the free-time version.
  await updateCard(store, r.id, r.key, { design: 'tree', params: 'to=Sam&theme=gold&date=2026-12-24' }, 'ip');
  assert.equal((await guestView(store, r.id)).params, 'to=Sam&theme=gold');
  // An edit made while payments are still off is free too.
  await updateCard(store, r.id, r.key, { design: 'tree', params: 'to=Sam&theme=rose' }, 'ip', off);
  assert.equal((await guestView(store, r.id)).params, 'to=Sam&theme=rose');
});

test('a save that crosses an approval never undoes the payment', async () => {
  const store = memoryStore();
  const r = await createCard(store, { design: 'tree', params: 'to=Sam' }, 'ip');
  // The owner approves between the save reading the card and writing it back.
  let fired = false;
  const get = store.get.bind(store);
  store.get = async k => { const v = await get(k); if (!fired && k === 'card:' + r.id) { fired = true; await markPaid(store, r.id, 'greeting'); } return v; };
  await updateCard(store, r.id, r.key, { design: 'tree', params: 'to=Asha' }, 'ip');
  const card = await readCard(store, r.id);
  assert.equal(card.paid, 'greeting');
  assert.deepEqual(card.lastPaid, { d: 'tree', p: 'to=Asha' });
});

test('invitation details on a paid card show at once, with nothing more to pay', async () => {
  const store = memoryStore();
  const r = await createCard(store, { design: 'tree', params: 'to=Sam' }, 'ip');
  await markPaid(store, r.id, 'greeting');
  await updateCard(store, r.id, r.key, { design: 'doors', params: 'to=Sam&date=2026-12-24' }, 'ip');
  const v = await guestView(store, r.id);
  assert.equal(v.used, '/doors');
  assert.ok(v.html.includes('2026-12-24'));
});

test('a saved card keeps a known layout and drops anything else', () => {
  assert.equal(new URLSearchParams(cleanCard({ design: 'tree', params: 'to=Sam&layout=santa' }).params).get('layout'), 'santa');
  assert.equal(new URLSearchParams(cleanCard({ design: 'tree', params: 'to=Sam&layout=<script>' }).params).get('layout'), null);
  assert.equal(new URLSearchParams(cleanCard({ design: 'tree', params: 'to=Sam&layout=classic' }).params).get('layout'), null);
});
