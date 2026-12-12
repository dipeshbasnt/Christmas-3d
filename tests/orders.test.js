import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryStore, markPaid, updateCard } from '../lib/cards.js';
import { createOrder, submitOrder, orderStatus, handleOrdersApi, cleanTxn, isTxn, EXPIRED } from '../lib/orders.js';
import { ENV, envOf, withCard, jsonRequest } from './helpers.js';

const CODE = /^RP-[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/;
const DAY = 24 * 3600e3;

test('creates one order per card with the right amount', async () => {
  const { store, id, key } = await withCard('tree');
  const a = await createOrder(store, { id, key }, 'ip');
  assert.equal(a.status, 201);
  assert.match(a.order.code, CODE);
  assert.equal(a.order.amount, 99);
  assert.equal(a.order.plan, 'greeting');
  const b = await createOrder(store, { id, key }, 'ip');
  assert.equal(b.order.code, a.order.code);
});

test('an upgrade costs the difference', async () => {
  const { store, id, key } = await withCard('tree');
  await markPaid(store, id, 'greeting');
  await updateCard(store, id, key, { design: 'tree', params: 'to=Sam&date=2026-12-24' }, 'ip');
  const o = await createOrder(store, { id, key }, 'ip');
  assert.equal(o.order.amount, 200);
  assert.equal(o.order.plan, 'invite');
});

test('nothing owed means no order', async () => {
  const free = await withCard('gift');
  assert.equal((await createOrder(free.store, { id: free.id, key: free.key }, 'ip')).status, 409);
  const { store, id, key } = await withCard('tree');
  await markPaid(store, id, 'greeting');
  await updateCard(store, id, key, { design: 'gift', params: 'to=Sam' }, 'ip');
  const r = await createOrder(store, { id, key }, 'ip');
  assert.equal(r.status, 409);
  assert.equal(r.error, 'Nothing to pay for this card.');
});

test('wrong key cannot order or read', async () => {
  const { store, id, key } = await withCard('tree');
  assert.equal((await createOrder(store, { id, key: 'nope' }, 'ip')).status, 403);
  const o = await createOrder(store, { id, key }, 'ip');
  assert.equal((await orderStatus(store, { code: o.order.code, key: 'nope' })).status, 403);
  assert.equal((await submitOrder(store, { code: o.order.code, key: 'nope', txn: 'TX01' }, 'ip')).status, 403);
});

test('submitting a transaction id', async () => {
  const { store, id, key } = await withCard('tree');
  const { order } = await createOrder(store, { id, key }, 'ip');
  const s = await submitOrder(store, { code: order.code, key, txn: ' ab-12cd ' }, 'ip');
  assert.equal(s.status, 200);
  assert.equal(s.order.status, 'submitted');
  await submitOrder(store, { code: order.code, key, txn: 'AB-12CD' }, 'ip');
  assert.deepEqual(await store.lrange('orders:submitted', 0, -1), [order.code]);
  for (const bad of ['12/34', '<b>', 'ab', 'x'.repeat(41)]) {
    const r = await submitOrder(store, { code: order.code, key, txn: bad }, 'ip');
    assert.equal(r.status, 400, bad);
    assert.equal(r.error, 'Check the transaction ID. Use only letters, numbers and dashes.');
  }
  const back = await orderStatus(store, { code: order.code, key });
  assert.deepEqual(Object.keys(back.order).sort(), ['amount', 'code', 'expires', 'plan', 'reason', 'status']);
  assert.equal(back.order.status, 'submitted');
});

test('expired orders cannot be submitted', async () => {
  const { store, id, key } = await withCard('tree');
  const now = Date.now();
  const { order } = await createOrder(store, { id, key }, 'ip', now);
  const r = await submitOrder(store, { code: order.code, key, txn: 'TX01' }, 'ip', now + DAY + 1);
  assert.equal(r.status, 410);
  assert.equal(r.error, EXPIRED);
  const fresh = await createOrder(store, { id, key }, 'ip', now + DAY + 1);
  assert.notEqual(fresh.order.code, order.code, 'an expired order is replaced');
});

test('API keeps the key out of the address and is off without settings', async () => {
  const { store, id, key } = await withCard('tree');
  const env = envOf(ENV);
  const made = await (await handleOrdersApi(jsonRequest('https://x.test/api/orders', 'POST', { id, key }), store, 'ip', env)).json();
  assert.match(made.code, CODE);
  const byQuery = await handleOrdersApi(new Request('https://x.test/api/orders?code=' + made.code + '&key=' + key), store, 'ip', env);
  assert.equal(byQuery.status, 403);
  const byHeader = await handleOrdersApi(new Request('https://x.test/api/orders?code=' + made.code, { headers: { 'X-Card-Key': key } }), store, 'ip', env);
  assert.equal(byHeader.status, 200);
  assert.equal(byHeader.headers.get('Cache-Control'), 'no-store');
  const byCard = await handleOrdersApi(new Request('https://x.test/api/orders?card=' + id, { headers: { 'X-Card-Key': key } }), store, 'ip', env);
  assert.equal((await byCard.json()).code, made.code);
  const other = await withCard('tree', 'to=Sue', store);
  const none = await handleOrdersApi(new Request('https://x.test/api/orders?card=' + other.id, { headers: { 'X-Card-Key': other.key } }), store, 'ip', env);
  assert.equal(none.status, 200);
  assert.deepEqual(await none.json(), { order: null });
  const off = await handleOrdersApi(new Request('https://x.test/api/orders'), store, 'ip', envOf({}));
  assert.equal(off.status, 503);
  assert.equal((await off.json()).enabled, false);
});

test('a transaction ID pasted with spaces or in small letters is accepted', () => {
  assert.equal(cleanTxn(' fp 1234 5678\n'), 'FP12345678');
  assert.ok(isTxn(cleanTxn('0abc 12d')));
});

test('while a payment is being checked, adding extras does not ask for the full price again', async () => {
  const { store, id, key } = await withCard('tree');
  const first = await createOrder(store, { id, key }, 'ip');
  await submitOrder(store, { code: first.order.code, key, txn: 'TXN1001' }, 'ip');
  await updateCard(store, id, key, { design: 'tree', params: 'to=Sam&date=2026-12-24' }, 'ip');
  const r = await createOrder(store, { id, key }, 'ip');
  assert.equal(r.status, 409);
  assert.match(r.error, /still checking your Rs 99 payment/);
  assert.match(r.error, /Rs 200/);                      // the difference they will owe once it is confirmed
});

test('while a payment is being checked, a change it still covers waits for that payment', async () => {
  const { store, id, key } = await withCard('tree');
  await updateCard(store, id, key, { design: 'tree', params: 'to=Sam&date=2026-12-24' }, 'ip');
  const first = await createOrder(store, { id, key }, 'ip');
  assert.equal(first.order.amount, 299);
  await submitOrder(store, { code: first.order.code, key, txn: 'TXN1002' }, 'ip');
  await updateCard(store, id, key, { design: 'tree', params: 'to=Sam' }, 'ip');   // extras removed: needs only Rs 99
  const r = await createOrder(store, { id, key }, 'ip');
  assert.equal(r.status, 200);
  assert.equal(r.order.code, first.order.code);          // the same Rs 299 payment, no second charge
});

test('an unpaid order for an old version is replaced by one for the card as it is now', async () => {
  const { store, id, key } = await withCard('tree');
  const first = await createOrder(store, { id, key }, 'ip');
  await updateCard(store, id, key, { design: 'tree', params: 'to=Sam&date=2026-12-24' }, 'ip');
  const r = await createOrder(store, { id, key }, 'ip');
  assert.equal(r.status, 201);
  assert.equal(r.order.amount, 299);
  assert.notEqual(r.order.code, first.order.code);
  const old = await submitOrder(store, { code: first.order.code, key, txn: 'TXN1003' }, 'ip');
  assert.equal(old.status, 410);                         // the old Rs 99 QR can no longer be paid
});

test('a payment being checked stays linked to its card as long as the order, not just 24 hours', async () => {
  const { store, id, key } = await withCard('tree');
  const ttls = {};
  const set = store.set.bind(store);
  store.set = (k, v, o) => { ttls[k.split(':')[0]] = o && o.ex; return set(k, v, o); };
  const { order } = await createOrder(store, { id, key }, 'ip');
  await submitOrder(store, { code: order.code, key, txn: 'TX-7001' }, 'ip');
  assert.ok(ttls['order-for'] >= 30 * 24 * 3600, 'order-for kept ' + ttls['order-for'] + ' s');
});
