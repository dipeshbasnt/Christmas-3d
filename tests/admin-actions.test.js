import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryStore, readCard, createCard, handleCardsApi } from '../lib/cards.js';
import { createOrder, submitOrder, orderStatus, saveOrder } from '../lib/orders.js';
import { approveOrder, rejectOrder, findOrder, handleAdminApi } from '../lib/admin-actions.js';
import { hashPassword } from '../lib/password.js';
import { totpAt, randomBase32, base32Decode } from '../lib/totp.js';
import { envOf, withCard, jsonRequest } from './helpers.js';

const DAY = 24 * 3600e3;
async function submitted(store = memoryStore(), txn = 'TX-0001', design = 'tree') {
  const { id, key } = await withCard(design, 'to=Sam', store);
  const { order } = await createOrder(store, { id, key }, 'ip');
  await submitOrder(store, { code: order.code, key, txn }, 'ip');
  return { store, id, key, code: order.code };
}

test('approving unlocks the card', async () => {
  const { store, id, key, code } = await submitted();
  const r = await approveOrder(store, code, 'ip');
  assert.equal(r.status, 200);
  assert.equal((await readCard(store, id)).paid, 'greeting');
  assert.deepEqual(await store.lrange('orders:submitted', 0, -1), []);
  assert.equal((await orderStatus(store, { code, key })).order.status, 'approved');
});

test('a transaction id unlocks only one order', async () => {
  const store = memoryStore();
  const a = await submitted(store, 'TX-9999');
  const b = await submitted(store, 'tx-9999');
  assert.equal((await approveOrder(store, a.code, 'ip')).status, 200);
  const second = await approveOrder(store, b.code, 'ip');
  assert.equal(second.status, 409);
  assert.equal(second.error, 'This transaction ID was already used.');
  assert.equal((await readCard(store, b.id)).paid, null);
});

test('approving twice is safe', async () => {
  const { store, code } = await submitted();
  assert.equal((await approveOrder(store, code, 'ip')).status, 200);
  assert.equal((await approveOrder(store, code, 'ip')).status, 200);
  assert.deepEqual(await store.lrange('orders:done', 0, -1), [code]);
});

test('pending orders cannot be approved', async () => {
  const store = memoryStore();
  const { id, key } = await withCard('tree', 'to=Sam', store);
  const { order } = await createOrder(store, { id, key }, 'ip');
  assert.equal((await approveOrder(store, order.code, 'ip')).status, 409);
});

test('a paid order can still be approved days later, and is kept until then', async () => {
  const store = memoryStore();
  const ttls = [];
  const set = store.set.bind(store);
  store.set = (k, v, o) => { if (k.startsWith('order:')) ttls.push(o && o.ex); return set(k, v, o); };
  const late = await submitted(store, 'TX-LATE');
  assert.ok(ttls.at(-1) > 7 * 24 * 3600, 'a submitted order must outlive the 24-hour payment window');
  assert.equal((await approveOrder(store, late.code, 'ip', Date.now() + 3 * DAY)).status, 200);
});

test('reject needs a reason and tells the customer', async () => {
  const { store, key, code } = await submitted();
  assert.equal((await rejectOrder(store, code, '  ', 'ip')).status, 400);
  assert.equal((await rejectOrder(store, code, 'We could not find this payment', 'ip')).status, 200);
  const o = (await orderStatus(store, { code, key })).order;
  assert.equal(o.status, 'rejected');
  assert.equal(o.reason, 'We could not find this payment');
  assert.deepEqual(await store.lrange('orders:submitted', 0, -1), []);
  assert.equal((await submitOrder(store, { code, key, txn: 'TX-0002' }, 'ip')).order.status, 'submitted', 'the customer can try again');
});

test('find an order by code or transaction id', async () => {
  const { store, code } = await submitted(memoryStore(), 'TX-FIND');
  await approveOrder(store, code, 'ip');
  assert.equal((await findOrder(store, code)).code, code);
  assert.equal((await findOrder(store, 'tx-find')).code, code);
  assert.equal(await findOrder(store, 'nothing'), null);
});

// ---------- Through the API, with a real login ----------

async function session(store) {
  const secret = randomBase32();
  const env = envOf({ ADMIN_PASSWORD_HASH: await hashPassword('pw-for-tests-only', 1000), ADMIN_TOTP_SECRET: secret, SESSION_SECRET: 'test-session-secret-0123456789' });
  const code = await totpAt(base32Decode(secret), Math.floor(Date.now() / 30000));
  const res = await handleAdminApi(jsonRequest('https://cards.test/api/admin?do=login', 'POST', { password: 'pw-for-tests-only', code }, { Origin: 'https://cards.test' }), store, env, 'ip');
  assert.equal(res.status, 200);
  const cookie = res.headers.get('Set-Cookie').split(';')[0];
  const call = (path, method = 'GET', body, headers = {}) =>
    handleAdminApi(jsonRequest('https://cards.test/api/admin?do=' + path.replace('?', '&'), method, body, { Cookie: cookie, Origin: 'https://cards.test', 'X-Rato-Admin': '1', ...headers }), store, env, 'ip');
  return { env, call };
}

test('admin api refuses without a session', async () => {
  const { store, code } = await submitted();
  const env = envOf({ ADMIN_PASSWORD_HASH: 'x', ADMIN_TOTP_SECRET: 'JBSWY3DPEHPK3PXP', SESSION_SECRET: 'test-session-secret-0123456789' });
  const anon = await handleAdminApi(new Request('https://cards.test/api/admin?do=orders'), store, env, 'ip');
  assert.equal(anon.status, 401);
  assert.equal(anon.headers.get('Cache-Control'), 'no-store');
  const { call } = await session(store);
  const evil = await call('approve', 'POST', { code }, { Origin: 'https://evil.example' });
  assert.equal(evil.status, 401);
  assert.equal((await readCard(store, (await findOrder(store, code)).card)).paid, null);
});

test('admin api lists, approves and logs', async () => {
  const { store, code } = await submitted();
  const { call } = await session(store);
  const list = await (await call('orders?list=submitted')).json();
  assert.equal(list.orders[0].code, code);
  assert.equal(list.orders[0].txn, 'TX-0001');
  assert.equal((await call('approve', 'POST', { code })).status, 200);
  const done = await (await call('orders?list=done')).json();
  assert.equal(done.orders[0].status, 'approved');
  const log = await (await call('audit')).json();
  assert.ok(log.entries.some(e => e.what === 'approve' && e.code === code));
  assert.equal((await call('logout', 'POST')).status, 200);
  assert.equal((await call('orders?list=submitted')).status, 401);
});

test('new edit link replaces the old key', async () => {
  const { store, id, key, code } = await submitted();
  const { call } = await session(store);
  const res = await (await call('new-link', 'POST', { code })).json();
  assert.match(res.editUrl, new RegExp('^https://cards.test/\\?edit=' + id + '#[\\w-]{30,}$'));
  const put = await handleCardsApi(jsonRequest('https://cards.test/api/cards?id=' + id, 'PUT', { key, design: 'tree', params: 'to=Sue' }), store, 'ip');
  assert.equal(put.status, 403);
});

async function pending(store = memoryStore()) {
  const { id, key } = await withCard('tree', 'to=Sam', store);
  const { order } = await createOrder(store, { id, key }, 'ip');
  return { store, id, key, code: order.code };
}

test('a payment the customer never reported can be approved with the transaction ID from the bank app, even days later', async () => {
  const { store, id, key, code } = await pending();
  const r = await approveOrder(store, code, 'ip', Date.now() + 3 * DAY, ' tx 7788 ');
  assert.equal(r.status, 200);
  assert.equal(r.order.txn, 'TX7788');
  assert.equal((await readCard(store, id)).paid, 'greeting');
  assert.equal((await orderStatus(store, { code, key })).order.status, 'approved');
  const log = (await store.lrange('audit', 0, 0)).map(e => JSON.parse(e))[0];
  assert.equal(log.what, 'approve');
  assert.equal(log.byOwner, true);                       // the log shows the owner typed the transaction ID
});

test('a typed transaction ID must look real and is checked like any other: it unlocks only one order', async () => {
  const store = memoryStore();
  const a = await submitted(store, 'TX-5555');
  assert.equal((await approveOrder(store, a.code, 'ip')).status, 200);
  const b = await pending(store);
  assert.equal((await approveOrder(store, b.code, 'ip', Date.now(), 'tx-5555')).status, 409);
  assert.equal((await approveOrder(store, b.code, 'ip', Date.now(), '<x>')).status, 400);
  assert.equal((await readCard(store, b.id)).paid, null);
});

test('an unpaid order stays findable for 30 days, so a late payment can still be matched', async () => {
  const store = memoryStore();
  const ttls = [];
  const set = store.set.bind(store);
  store.set = (k, v, o) => { if (k.startsWith('order:')) ttls.push(o && o.ex); return set(k, v, o); };
  await pending(store);
  assert.ok(ttls.at(-1) >= 30 * 24 * 3600);
});

test('admin api: find a payment the customer never reported and approve it with the typed transaction ID', async () => {
  const { store, id, code } = await pending();
  const { call } = await session(store);
  const found = await (await call('find?q=' + code)).json();
  assert.equal(found.order.status, 'pending');
  assert.equal((await call('approve', 'POST', { code })).status, 409);             // no ID, no approval
  assert.equal((await call('approve', 'POST', { code, txn: 'FP-123456' })).status, 200);
  assert.equal((await readCard(store, id)).paid, 'greeting');
});

test('the admin list shows every waiting payment on a busy weekend, not just the newest 50', async () => {
  const store = memoryStore();
  // 60 payments waiting (written directly: one visitor may only start a few orders an hour).
  const codes = Array.from({ length: 60 }, (_, i) => 'RP-' + 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[i % 31] + 'AAAA' + 'BC'[Math.floor(i / 31)]);
  for (const code of codes) {
    await saveOrder(store, { code, card: 'abcdefg', plan: 'greeting', amount: 99, status: 'submitted', txn: 'TX-' + code.slice(3), reason: '', created: 1, expires: 2 });
    await store.lpush('orders:submitted', code);
  }
  const oldest = codes[0];
  const { call } = await session(store);
  const list = await (await call('orders?list=submitted')).json();
  assert.equal(list.orders.length, 60);
  assert.equal(list.orders.at(-1).code, oldest);
});
