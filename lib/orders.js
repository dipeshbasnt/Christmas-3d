// Orders for manual QR payment.
//
// A customer pays the company's business QR code with the exact amount and writes the
// order code in the remarks, then types their transaction ID here. The owner checks the
// payment in the company's own bank or wallet app and approves it on the admin page
// (lib/admin.js). Nothing the customer sends counts as proof of payment.
//
// Storage: order:<code> (the order), order-for:<card id> (the card's open order code),
// orders:submitted (codes waiting for the owner, newest first).

import { readCard, keyMatches, isCardId, allowedIn, json, readJsonBody } from './cards.js';
import { needsPlan, owed, covers, higher } from './plans.js';
import { randomBytes } from './crypto-util.js';

export const ORDER_HOURS = 24;
const OPEN_MS = ORDER_HOURS * 3600 * 1000;
const KEEP_DECIDED_SECONDS = 400 * 24 * 3600;
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
const CODE_PATTERN = /^RP-[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/;
const TXN_PATTERN = /^[A-Z0-9-]{4,40}$/;
const LIMITS = { create: [30, 3600], submit: [20, 3600], status: [600, 3600] };

export const SETTINGS = ['ADMIN_PASSWORD_HASH', 'ADMIN_TOTP_SECRET', 'SESSION_SECRET'];
// Payments are on only when every admin setting is present; otherwise the site works as before.
export const paymentsEnabled = env => SETTINGS.every(name => Boolean(env(name)));

export const isOrderCode = code => CODE_PATTERN.test(String(code || ''));
export const cleanTxn = txn => String(txn || '').replace(/\s+/g, '').toUpperCase(); // pasted IDs often carry spaces
export const isTxn = txn => TXN_PATTERN.test(txn);
export const isExpired = (order, now = Date.now()) => now > order.expires;
export const EXPIRED = 'This payment has expired or your card changed since. Start a new payment. If you already paid this one, message us on WhatsApp with its order code.';

// Random code with no bias: draws bytes and skips those beyond the last whole multiple.
function randomCode() {
  const limit = 256 - (256 % CODE_CHARS.length);
  let out = '';
  while (out.length < 6) {
    for (const b of randomBytes(12)) {
      if (b < limit && out.length < 6) out += CODE_CHARS[b % CODE_CHARS.length];
    }
  }
  return 'RP-' + out;
}

export async function readOrder(store, code) {
  if (!isOrderCode(code)) return null;
  const raw = await store.get('order:' + code);
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}

// Saves an order. An unpaid one can be paid for one day, but its record is kept 30 days: a customer who paid
// and never sent the transaction ID can still be found and approved. Once there is a transaction ID it is
// kept as a long record, so the owner can still approve it after a busy weekend.
const KEEP_PENDING_SECONDS = 30 * 24 * 3600;
export function saveOrder(store, order) {
  return store.set('order:' + order.code, JSON.stringify(order), { ex: order.status === 'pending' ? KEEP_PENDING_SECONDS : KEEP_DECIDED_SECONDS });
}

// What the customer sees about their order.
export const publicOrder = o => ({ code: o.code, plan: o.plan, amount: o.amount, status: o.status, reason: o.reason || '', expires: o.expires });

const result = (status, order) => ({ status, order: publicOrder(order) });
const fail = (status, error) => ({ status, error });
const tooMany = () => fail(429, 'Too many tries in a short time. Try again in a few minutes.');

// The card and order, checked against the card's edit key.
async function ownedOrder(store, code, key) {
  const order = await readOrder(store, code);
  if (!order) return { error: fail(404, 'This order was not found.') };
  const card = await readCard(store, order.card);
  if (!(await keyMatches(card, key))) return { error: fail(403, 'This edit link is not valid for this card.') };
  return { order };
}

export async function createOrder(store, { id, key } = {}, ip, now = Date.now()) {
  if (!isCardId(id)) return fail(404, 'This card no longer exists.');
  const card = await readCard(store, id);
  if (!card) return fail(404, 'This card no longer exists.');
  if (!(await keyMatches(card, key))) return fail(403, 'This edit link is not valid for this card.');
  const plan = needsPlan(card.design, card.params);
  const amount = owed(card.paid, plan);
  if (!amount) return fail(409, 'Nothing to pay for this card.');

  const open = await readOrder(store, await store.get('order-for:' + id));
  // A payment that is being checked is never asked for twice: if it covers the card as it is now, the card
  // waits for it; if the customer added more since, the difference can be paid once it is confirmed.
  if (open && open.status === 'submitted') {
    if (covers(open.plan, plan)) return result(200, open);
    return fail(409, `We are still checking your Rs ${open.amount} payment (${open.code}). Once it is confirmed, you can pay the Rs ${owed(higher(card.paid, open.plan), plan)} difference for what you added.`);
  }
  if (open && open.status === 'pending' && !isExpired(open, now)) {
    if (open.plan === plan && open.amount === amount) return result(200, open);
    // The card changed since this payment was started: its QR (with the old amount) stops working.
    await saveOrder(store, { ...open, expires: now - 1 });
  }
  if (!(await allowedIn(store, 'order-create', ip, ...LIMITS.create))) return tooMany();
  for (let tries = 0; tries < 5; tries++) {
    const order = { code: randomCode(), card: id, plan, amount, status: 'pending', txn: '', reason: '', created: now, expires: now + OPEN_MS };
    if (await store.set('order:' + order.code, JSON.stringify(order), { nx: true, ex: KEEP_PENDING_SECONDS })) {
      await store.set('order-for:' + id, order.code, { ex: Math.ceil(OPEN_MS / 1000) });
      return result(201, order);
    }
  }
  return fail(503, 'Could not start the payment. Try again.');
}

export async function submitOrder(store, { code, key, txn } = {}, ip, now = Date.now()) {
  const cleaned = cleanTxn(txn);
  if (!isTxn(cleaned)) return fail(400, 'Check the transaction ID. Use only letters, numbers and dashes.');
  const { order, error } = await ownedOrder(store, code, key);
  if (error) return error;
  if (order.status === 'approved') return result(200, order);
  if (isExpired(order, now)) return fail(410, EXPIRED);
  if (!(await allowedIn(store, 'order-submit', ip, ...LIMITS.submit))) return tooMany();
  Object.assign(order, { status: 'submitted', txn: cleaned, reason: '', submitted: now });
  await saveOrder(store, order);
  // Keep the card linked to this payment until it is decided (not just its 24 hours to pay), so a customer
  // reopening the card over a weekend sees "being checked" and is never asked to pay again.
  await store.set('order-for:' + order.card, order.code, { ex: KEEP_DECIDED_SECONDS });
  await store.lrem('orders:submitted', order.code); // listed once, newest first
  await store.lpush('orders:submitted', order.code);
  return result(200, order);
}

export async function orderStatus(store, { code, key } = {}) {
  const { order, error } = await ownedOrder(store, code, key);
  return error || result(200, order);
}

// The /api/orders endpoint. The card's edit key always travels in the X-Card-Key header
// (GET) or the JSON body (POST/PUT), never in the address.
//   GET                        -> { enabled }
//   GET ?code=RP-XXXXXX        -> order      (header X-Card-Key)
//   GET ?card=<id>             -> open order, or { order: null } (header X-Card-Key)
//   POST { id, key }           -> order
//   PUT  { code, key, txn }    -> order
export async function handleOrdersApi(request, store, ip, env) {
  if (!store || !paymentsEnabled(env)) return json(503, { enabled: false });
  const url = new URL(request.url);
  const send = r => (r.error ? json(r.status, { error: r.error }) : json(r.status, r.order));
  try {
    if (request.method === 'GET') {
      const key = request.headers.get('x-card-key');
      const card = url.searchParams.get('card');
      let code = url.searchParams.get('code');
      if (!code && !card) return json(200, { enabled: true, hours: ORDER_HOURS });
      if (!(await allowedIn(store, 'order-status', ip, ...LIMITS.status))) return send(tooMany());
      if (card) {
        if (!isCardId(card) || !(await keyMatches(await readCard(store, card), key))) return json(403, { error: 'This edit link is not valid for this card.' });
        code = await store.get('order-for:' + card);
        if (!code) return json(200, { order: null }); // nothing to pay right now
      }
      return send(await orderStatus(store, { code, key }));
    }
    if (request.method !== 'POST' && request.method !== 'PUT') return json(405, { error: 'Not allowed.' });
    const { body, error } = await readJsonBody(request, 1024);
    if (error) return error;
    return send(request.method === 'POST' ? await createOrder(store, body, ip) : await submitOrder(store, body, ip));
  } catch {
    return json(503, { error: 'Payments are not working right now. Try again in a minute.' });
  }
}
