// Short, editable card links ("dynamic QR").
//
// A card is saved once and gets a short address like /c/k7x2mpq. The QR code and the
// WhatsApp message point at that address, so the sender can change the words later
// (with their private edit key) and the printed QR code keeps working.
//
// Storage is Upstash Redis over its REST API (plain fetch, no SDK), so this file runs on
// Vercel (Node and Edge), Netlify (Functions and Edge Functions) and the local dev server.
// When no database is set up, everything falls back to the old long links.

import { buildMetaForCard, injectMeta } from './og.js';
import { needsPlan, covers, higher, themeAllowed, LAYOUTS } from './plans.js';
import { randomBytes, b64url, sha256, sameText } from './crypto-util.js';

const ID_CHARS = 'abcdefghijkmnpqrstuvwxyz23456789'; // no 0/o, 1/l
const ID_LENGTH = 7;
const ID_PATTERN = /^[a-z2-9]{7}$/;
const KEEP_SECONDS = 400 * 24 * 3600; // a card lasts about 13 months after its last change
const LIMITS = { create: 20, update: 120 }; // per visitor, per hour

export const DESIGNS = ['gift', 'envelope', 'globe', 'tree', 'doors'];

// ---------- Storage ----------

// Upstash Redis via REST. `env` is a function that reads an environment variable.
// Vercel's Upstash integration sets KV_REST_API_URL / KV_REST_API_TOKEN;
// a database made on upstash.com gives UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN.
// If the database was connected with a custom prefix (for example STORAGE_KV_REST_API_URL),
// pass all variables as `all` and the matching pair is found by its ending.
export function findRedisEnv(env, all) {
  let url = env('UPSTASH_REDIS_REST_URL') || env('KV_REST_API_URL');
  let token = env('UPSTASH_REDIS_REST_TOKEN') || env('KV_REST_API_TOKEN');
  if ((!url || !token) && all) {
    for (const [name, value] of Object.entries(all)) {
      const m = /^(.*)_(REST_API_URL|REDIS_REST_URL)$/.exec(name);
      if (!m || !value) continue;
      const t = all[m[1] + '_' + m[2].replace('URL', 'TOKEN')];
      if (t) { url = value; token = t; break; }
    }
  }
  return url && token ? { url, token } : null;
}

export function storeFromEnv(env, all) {
  const found = findRedisEnv(env, all);
  if (!found) return null;
  const { url, token } = found;
  const run = async (...command) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(command.map(String))
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error('Storage error: ' + (data.error || res.status));
    return data.result;
  };
  return {
    get: key => run('GET', key),
    set: (key, value, { nx = false, ex } = {}) => run('SET', key, value, ...(nx ? ['NX'] : []), ...(ex ? ['EX', ex] : [])).then(r => r === 'OK'),
    incr: key => run('INCR', key).then(Number),
    expire: (key, seconds) => run('EXPIRE', key, seconds),
    del: key => run('DEL', key),
    lpush: (key, value) => run('LPUSH', key, value),
    lrange: (key, start, stop) => run('LRANGE', key, start, stop),
    lrem: (key, value) => run('LREM', key, 0, value).then(Number),
    ltrim: (key, start, stop) => run('LTRIM', key, start, stop)
  };
}

// In-memory storage for the local dev server and tests.
export function memoryStore() {
  const data = new Map();
  const alive = key => {
    const e = data.get(key);
    if (e && e.until && e.until < Date.now()) { data.delete(key); return null; }
    return e || null;
  };
  return {
    async get(key) { const e = alive(key); return e ? e.value : null; },
    async set(key, value, { nx = false, ex } = {}) {
      if (nx && alive(key)) return false;
      data.set(key, { value: String(value), until: ex ? Date.now() + ex * 1000 : 0 });
      return true;
    },
    async incr(key) {
      const e = alive(key);
      const n = (e ? Number(e.value) : 0) + 1;
      data.set(key, { value: String(n), until: e ? e.until : 0 });
      return n;
    },
    async expire(key, seconds) { const e = alive(key); if (e) e.until = Date.now() + seconds * 1000; return e ? 1 : 0; },
    async del(key) { return data.delete(key) ? 1 : 0; },
    // Lists are kept as arrays, newest first, like Redis LPUSH.
    async lpush(key, value) { const e = alive(key); const list = e ? e.value : []; list.unshift(String(value)); data.set(key, { value: list, until: e ? e.until : 0 }); return list.length; },
    async lrange(key, start, stop) { const e = alive(key); const list = e ? e.value : []; return list.slice(start, stop < 0 ? list.length + stop + 1 : stop + 1); },
    async lrem(key, value) { const e = alive(key); if (!e) return 0; const before = e.value.length; e.value = e.value.filter(v => v !== String(value)); return before - e.value.length; },
    async ltrim(key, start, stop) { const e = alive(key); if (e) e.value = e.value.slice(start, stop < 0 ? e.value.length + stop + 1 : stop + 1); return 'OK'; }
  };
}

// ---------- Card details ----------

const TEXT = { to: 30, msg: 80, from: 30, note: 240, l1: 20, l2: 20, l3: 20, l4: 20, v1: 60, v2: 60, v3: 60, v4: 60 };
const plain = (s, max) => String(s || '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);

// Keeps only the details a card understands, each cleaned and cut to length, in a fixed order.
export function cleanCard(input) {
  const design = DESIGNS.includes(input && input.design) ? input.design : null;
  if (!design) return { error: 'Choose a card style.' };
  const src = new URLSearchParams(typeof input.params === 'string' ? input.params : '');
  const out = new URLSearchParams();
  for (const key of ['to', 'msg', 'from', 'note']) {
    const v = plain(src.get(key), TEXT[key]);
    if (v) out.set(key, v);
  }
  if (!out.get('to')) return { error: 'Add a name first.' };
  const photo = plain(src.get('photo'), 500);
  if (/^https:\/\/[^\s"'<>]{4,}$/i.test(photo)) out.set('photo', photo);
  const wa = String(src.get('wa') || '').replace(/[\s+()\-.]/g, '');
  if (/^\d{8,15}$/.test(wa)) out.set('wa', wa);
  const mail = plain(src.get('mail'), 120);
  if (/^[^\s@<>"',?&=]+@[^\s@<>"',?&=]+\.[^\s@<>"',?&=]+$/.test(mail)) out.set('mail', mail);
  if (themeAllowed(design, src.get('theme'))) out.set('theme', src.get('theme'));
  if (LAYOUTS.includes(src.get('layout'))) out.set('layout', src.get('layout'));
  let n = 0;
  for (let i = 1; i <= 4; i++) {
    const l = plain(src.get('l' + i), TEXT['l' + i]), v = plain(src.get('v' + i), TEXT['v' + i]);
    if (l && v) { n++; out.set('l' + n, l); out.set('v' + n, v); }
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(src.get('date') || '')) {
    out.set('date', src.get('date'));
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(src.get('time') || '')) out.set('time', src.get('time'));
  }
  return { design, params: out.toString() };
}

// ---------- Keys and ids ----------

function randomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(ID_LENGTH));
  return [...bytes].map(b => ID_CHARS[b % ID_CHARS.length]).join('');
}
const randomKey = () => b64url(randomBytes(24));

export const isCardId = id => ID_PATTERN.test(String(id || ''));

// A visitor's address, hashed. Addresses are never stored as they are.
export const visitorHash = async ip => (await sha256('rato:' + (ip || 'unknown'))).slice(0, 20);

// Counts an action per visitor in fixed windows of `seconds`; false once over `limit`.
export async function allowedIn(store, action, ip, limit, seconds) {
  const window = Math.floor(Date.now() / (seconds * 1000));
  const key = 'rl:' + action + ':' + (await visitorHash(ip)) + ':' + window;
  const n = await store.incr(key);
  if (n === 1) await store.expire(key, seconds);
  return n <= limit;
}
const allowed = (store, action, ip) => allowedIn(store, action, ip, LIMITS[action], 3600);

// ---------- Card actions ----------

// Stored record: d design, p details, h edit-key hash, c created, u updated,
// t package paid for (null: nothing yet), pp last version that payment covers ({ d, p } or null).
// The newest t and pp live in their own keys (paid:<id>, shown:<id>); the record's copies are only the fallback
// for cards saved before. So a customer's save that crosses the owner's approval can never write back "unpaid".
// `payments: false` (the admin settings are missing) means every card works free, as before payments existed.
const isCovered = (paid, d, p, payments = true) => !payments || covers(paid, needsPlan(d, p));
const saveRecord = (store, id, rec) => store.set('card:' + id, JSON.stringify(rec), { ex: KEEP_SECONDS });
const PAID = id => 'paid:' + id, SHOWN = id => 'shown:' + id;
const saveShown = (store, id, d, p) => store.set(SHOWN(id), JSON.stringify({ d, p }), { ex: KEEP_SECONDS });
async function readRecord(store, id) {
  if (!isCardId(id)) return null;
  const raw = await store.get('card:' + id);
  if (!raw) return null;
  try {
    const r = JSON.parse(raw);
    // Cards saved before packages existed count as fully paid.
    if (!('t' in r)) { r.t = 'invite'; r.pp = { d: r.d, p: r.p }; }
    const [t, pp] = await Promise.all([store.get(PAID(id)), store.get(SHOWN(id))]);
    if (t) r.t = t;
    if (pp) r.pp = JSON.parse(pp);
    return r;
  } catch { return null; }
}

export async function createCard(store, input, ip, { payments = true } = {}) {
  const card = cleanCard(input);
  if (card.error) return { status: 400, error: card.error };
  if (!(await allowed(store, 'create', ip))) return { status: 429, error: 'Too many cards in a short time. Try again in a few minutes.' };
  const key = randomKey();
  const now = Date.now();
  const pp = isCovered(null, card.design, card.params, payments) ? { d: card.design, p: card.params } : null;
  const record = JSON.stringify({ d: card.design, p: card.params, h: await sha256(key), c: now, u: now, t: null, pp });
  for (let tries = 0; tries < 5; tries++) {
    const id = randomId();
    if (await store.set('card:' + id, record, { nx: true, ex: KEEP_SECONDS })) {
      return { status: 201, id, key, design: card.design, params: card.params };
    }
  }
  return { status: 503, error: 'Could not save the card. Try again.' };
}

export async function readCard(store, id) {
  const r = await readRecord(store, id);
  return r && { design: r.d, params: r.p, h: r.h, c: r.c, u: r.u, paid: r.t, lastPaid: r.pp };
}

// Checks a card's private edit key.
export async function keyMatches(card, key) {
  return Boolean(card && key) && sameText(await sha256(String(key)), card.h);
}

// Records a payment: raises the package (never lowers it) and, if the card as it is now
// is covered, makes it the version guests see. Safe to repeat.
export async function markPaid(store, id, plan) {
  const r = await readRecord(store, id);
  if (!r) return false;
  const t = higher(r.t, plan);
  await store.set(PAID(id), t, { ex: KEEP_SECONDS });
  if (isCovered(t, r.d, r.p)) await saveShown(store, id, r.d, r.p);
  return true;
}

// Replaces a card's edit key (for a customer who lost their edit link). The old link stops working.
export async function newEditKey(store, id) {
  const r = await readRecord(store, id);
  if (!r) return null;
  const key = randomKey();
  r.h = await sha256(key);
  await saveRecord(store, id, r);
  return key;
}

export async function updateCard(store, id, key, input, ip, { payments = true } = {}) {
  const existing = await readRecord(store, id);
  if (!existing) return { status: 404, error: 'This card no longer exists.' };
  if (!(await keyMatches(existing, key))) return { status: 403, error: 'This edit link is not valid for this card.' };
  const card = cleanCard(input);
  if (card.error) return { status: 400, error: card.error };
  if (!(await allowed(store, 'update', ip))) return { status: 429, error: 'Too many changes in a short time. Try again in a few minutes.' };
  await saveRecord(store, id, { ...existing, d: card.design, p: card.params, u: Date.now() });
  // Only a save the payment covers changes what guests see; the payment itself is never written here.
  if (isCovered(existing.t, card.design, card.params, payments)) await saveShown(store, id, card.design, card.params);
  else await store.expire(SHOWN(id), KEEP_SECONDS);
  await store.expire(PAID(id), KEEP_SECONDS);   // these last as long as the card
  return { status: 200, id, design: card.design, params: card.params };
}

// ---------- HTTP ----------

export const json = (status, body, extra = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', ...extra }
});

// Reads a small JSON request body. Returns { body } or { error: Response }.
export async function readJsonBody(request, max = 4096) {
  if (!(request.headers.get('content-type') || '').includes('application/json')) return { error: json(415, { error: 'Send JSON.' }) };
  const text = await request.text();
  if (text.length > max) return { error: json(413, { error: 'That is too long.' }) };
  try {
    const body = JSON.parse(text);
    return body && typeof body === 'object' && !Array.isArray(body) ? { body } : { error: json(400, { error: 'Send JSON.' }) };
  } catch { return { error: json(400, { error: 'Send JSON.' }) }; }
}

// The /api/cards endpoint. Works with any host that speaks standard Request/Response.
//   GET              -> { enabled }            (does this site have short links?)
//   GET ?id=k7x2mpq  -> { design, params, paid } (to load a card back into the maker; header X-Card-Key)
//   POST { design, params }                   -> { id, key, url }
//   PUT  ?id=...  { key, design, params }      -> { id, url }
export async function handleCardsApi(request, store, ip, options = {}) {
  if (!store) return json(503, { enabled: false });
  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  try {
    if (request.method === 'GET') {
      if (!id) return json(200, { enabled: true });
      // Loading a card back into the maker shows its latest (possibly unpaid) version, so it needs the edit key.
      const card = await readCard(store, id);
      if (!card) return json(404, { error: 'This card no longer exists.' });
      if (!(await keyMatches(card, request.headers.get('x-card-key')))) return json(403, { error: 'This edit link is not valid for this card.' });
      return json(200, { design: card.design, params: card.params, paid: card.paid });
    }
    if (request.method !== 'POST' && request.method !== 'PUT') return json(405, { error: 'Not allowed.' });
    const { body, error } = await readJsonBody(request);
    if (error) return error;
    const result = request.method === 'POST'
      ? await createCard(store, body, ip, options)
      : await updateCard(store, id, body.key, body, ip, options);
    if (result.error) return json(result.status, { error: result.error });
    const out = { id: result.id, url: url.origin + '/c/' + result.id, design: result.design, params: result.params };
    if (result.key) out.key = result.key;
    return json(result.status, out);
  } catch (e) {
    return json(503, { error: 'Cards cannot be saved right now. Try again in a minute.' });
  }
}

// The short address /c/<id>: the card's page with its details and its own link preview.
// `fetchPage(path)` returns the static page's Response (for example '/gift' or '/404').
export async function renderShortCard(request, store, fetchPage, { payments = true } = {}) {
  const url = new URL(request.url);
  const id = url.pathname.replace(/^\/c\//, '').replace(/\/$/, '');
  let card = null;
  if (store) { try { card = await readCard(store, id); } catch { card = null; } }
  if (!card) {
    const page = await fetchPage('/404');
    return new Response(await page.text(), { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  // Guests see the newest version that payment covers; nothing paid yet means the waiting page.
  const shown = isCovered(card.paid, card.design, card.params, payments) ? { d: card.design, p: card.params } : card.lastPaid;
  const page = await fetchPage(shown ? '/' + shown.d : '/pending');
  let html = await page.text();
  const preview = shown || { d: card.design, p: card.params };
  html = injectMeta(html, buildMetaForCard(url.origin, preview.d, preview.p, url.origin + '/c/' + id));
  let data = '<meta name="robots" content="noindex">\n';
  if (shown) {
    const status = covers(card.paid, 'greeting') || needsPlan(shown.d, shown.p) !== 'free' ? 'paid' : 'free';
    data += '<script>window.RATO_CARD = ' + JSON.stringify(shown.p).replace(/</g, '\\u003c') +
      ';window.RATO_STATUS = "' + status + '";</script>\n';
  }
  html = html.replace('</head>', data + '</head>');
  // Keep the page's own security headers, and mark the card as private and always fresh.
  const headers = new Headers(page.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  headers.delete('etag');
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', shown ? 'no-cache' : 'no-store');
  headers.set('X-Robots-Tag', 'noindex');
  return new Response(html, { status: 200, headers });
}
