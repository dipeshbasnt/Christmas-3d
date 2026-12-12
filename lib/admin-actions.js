// What the owner can do on the admin page: see payments to check, approve or reject them,
// find an order, give a customer a new edit link, and read the audit log.
// Every route except login needs a logged-in owner (lib/admin.js).

import { markPaid, newEditKey, json, readJsonBody } from './cards.js';
import { readOrder, saveOrder, isOrderCode, cleanTxn, isTxn, paymentsEnabled } from './orders.js';
import { audit, login, logout, requireAdmin } from './admin.js';

const KEEP_TXN_SECONDS = 400 * 24 * 3600;
const DONE_KEEP = 500;

const fail = (status, error) => ({ status, error });
const ok = order => ({ status: 200, order });

// Moves a decided order from the waiting list to the history.
async function file(store, order) {
  await store.lrem('orders:submitted', order.code);
  await store.lrem('orders:done', order.code);
  await store.lpush('orders:done', order.code);
  await store.ltrim('orders:done', 0, DONE_KEEP - 1);
}

// Approve only after finding the payment in the company's own bank or wallet app.
// Order of steps makes a repeat safe: claim the transaction ID, unlock the card, then file the order.
// A customer who paid but never sent the transaction ID (phone died, page closed, the 24 hours ran out) is
// approved the same way: the owner types the transaction ID they can see in their own app (txn). It is held
// to the same rules: it must look real and can unlock only one order. The log notes the owner typed it.
export async function approveOrder(store, code, ip, now = Date.now(), txn = '') {
  const order = await readOrder(store, code);
  if (!order) return fail(404, 'This order was not found.');
  if (order.status === 'approved') return ok(order);
  const byOwner = order.status === 'pending' && Boolean(txn);
  if (byOwner) {
    const typed = cleanTxn(txn);
    if (!isTxn(typed)) return fail(400, 'Check the transaction ID. Use only letters, numbers and dashes.');
    order.txn = typed;
  }
  if (order.status !== 'submitted' && !byOwner) return fail(409, 'This order has no transaction ID yet. If you can see the payment in your app, type its transaction ID to approve it.');
  const txnKey = 'txn:' + order.txn;
  if (!(await store.set(txnKey, order.code, { nx: true, ex: KEEP_TXN_SECONDS })) && (await store.get(txnKey)) !== order.code) {
    await audit(store, 'approve-refused', { code: order.code, reason: 'transaction ID used before' }, ip);
    return fail(409, 'This transaction ID was already used.');
  }
  if (!(await markPaid(store, order.card, order.plan))) return fail(404, 'The card for this order no longer exists.');
  Object.assign(order, { status: 'approved', decided: now });
  await saveOrder(store, order);
  await file(store, order);
  if ((await store.get('order-for:' + order.card)) === order.code) await store.del('order-for:' + order.card);
  await audit(store, 'approve', { code: order.code, amount: order.amount, plan: order.plan, ...(byOwner && { byOwner: true }) }, ip);
  return ok(order);
}

export async function rejectOrder(store, code, reason, ip, now = Date.now()) {
  const why = String(reason || '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!why || why.length > 120) return fail(400, 'Write a short reason for the customer (up to 120 characters).');
  const order = await readOrder(store, code);
  if (!order) return fail(404, 'This order was not found.');
  if (order.status !== 'submitted') return fail(409, 'Only payments waiting for a check can be rejected.');
  Object.assign(order, { status: 'rejected', reason: why, decided: now });
  await saveOrder(store, order);
  await file(store, order);
  await audit(store, 'reject', { code: order.code, reason: why }, ip);
  return ok(order);
}

// Finds an order by its code or by the transaction ID of an approved payment.
export async function findOrder(store, q) {
  const text = String(q || '').trim().toUpperCase();
  if (isOrderCode(text)) return readOrder(store, text);
  const txn = cleanTxn(text);
  if (!isTxn(txn)) return null;
  const code = await store.get('txn:' + txn);
  return code ? readOrder(store, code) : null;
}

async function listOrders(store, which) {
  const codes = await store.lrange(which === 'done' ? 'orders:done' : 'orders:submitted', 0, 499);   // every waiting payment, even after a busy weekend
  return (await Promise.all(codes.map(c => readOrder(store, c)))).filter(Boolean);
}

// The /api/admin endpoint: ?do=login|logout|orders|find|audit|approve|reject|new-link
export async function handleAdminApi(request, store, env, ip) {
  if (!store || !paymentsEnabled(env)) return json(503, { enabled: false });
  const url = new URL(request.url);
  const route = url.searchParams.get('do') || ''; // /api/admin?do=<action>: one function on every host
  const send = r => (r.error ? json(r.status, { error: r.error }) : json(200, { order: r.order }));
  const sameSite = request.headers.get('origin') === url.origin;
  try {
    if (route === 'login') {
      if (request.method !== 'POST' || !sameSite) return json(403, { error: 'Not allowed.' });
      const { body, error } = await readJsonBody(request, 1024);
      if (error) return error;
      const r = await login(store, env, body, ip);
      return r.error ? json(r.status, { error: r.error }) : json(200, { ok: true }, { 'Set-Cookie': r.cookie });
    }
    if (!(await requireAdmin(request, store, env))) return json(401, { error: 'Log in first.' });
    if (request.method === 'GET') {
      if (route === 'orders') return json(200, { orders: await listOrders(store, url.searchParams.get('list')) });
      if (route === 'find') { const order = await findOrder(store, url.searchParams.get('q')); return order ? json(200, { order }) : json(404, { error: 'No order found.' }); }
      if (route === 'audit') return json(200, { entries: (await store.lrange('audit', 0, 199)).map(e => JSON.parse(e)) });
      return json(404, { error: 'Not found.' });
    }
    if (request.method !== 'POST') return json(405, { error: 'Not allowed.' });
    if (route === 'logout') { await audit(store, 'logout', {}, ip); return json(200, { ok: true }, { 'Set-Cookie': await logout(request, store, env) }); }
    const { body, error } = await readJsonBody(request, 1024);
    if (error) return error;
    if (route === 'approve') return send(await approveOrder(store, body.code, ip, Date.now(), typeof body.txn === 'string' ? body.txn.slice(0, 60) : ''));
    if (route === 'reject') return send(await rejectOrder(store, body.code, body.reason, ip));
    if (route === 'new-link') {
      const order = await findOrder(store, body.code);
      const key = order && (await newEditKey(store, order.card));
      if (!key) return json(404, { error: 'No card found for this order.' });
      await audit(store, 'new-link', { code: order.code }, ip);
      return json(200, { editUrl: url.origin + '/?edit=' + order.card + '#' + key });
    }
    return json(404, { error: 'Not found.' });
  } catch {
    return json(503, { error: 'Something went wrong. Try again in a minute.' });
  }
}
