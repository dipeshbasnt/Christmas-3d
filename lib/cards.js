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

const ID_CHARS = 'abcdefghijkmnpqrstuvwxyz23456789'; // no 0/o, 1/l
const ID_LENGTH = 7;
const ID_PATTERN = /^[a-z2-9]{7}$/;
const KEEP_SECONDS = 400 * 24 * 3600; // a card lasts about 13 months after its last change
const LIMITS = { create: 20, update: 120 }; // per visitor, per hour

export const DESIGNS = ['gift', 'envelope', 'globe'];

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
    expire: (key, seconds) => run('EXPIRE', key, seconds)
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
    async expire(key, seconds) { const e = alive(key); if (e) e.until = Date.now() + seconds * 1000; return e ? 1 : 0; }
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
  if (design === 'gift' && ['red', 'midnight'].includes(src.get('theme'))) out.set('theme', src.get('theme'));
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
function randomKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function sameText(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const isCardId = id => ID_PATTERN.test(String(id || ''));

// Counts actions per visitor per hour. The visitor's address is hashed, never stored as is.
async function allowed(store, action, ip) {
  const hour = Math.floor(Date.now() / 3600000);
  const key = 'rl:' + action + ':' + (await sha256('rato:' + (ip || 'unknown'))).slice(0, 20) + ':' + hour;
  const n = await store.incr(key);
  if (n === 1) await store.expire(key, 3600);
  return n <= LIMITS[action];
}

// ---------- Card actions ----------

export async function createCard(store, input, ip) {
  const card = cleanCard(input);
  if (card.error) return { status: 400, error: card.error };
  if (!(await allowed(store, 'create', ip))) return { status: 429, error: 'Too many cards in a short time. Try again in a few minutes.' };
  const key = randomKey();
  const now = Date.now();
  const record = JSON.stringify({ d: card.design, p: card.params, h: await sha256(key), c: now, u: now });
  for (let tries = 0; tries < 5; tries++) {
    const id = randomId();
    if (await store.set('card:' + id, record, { nx: true, ex: KEEP_SECONDS })) {
      return { status: 201, id, key, design: card.design, params: card.params };
    }
  }
  return { status: 503, error: 'Could not save the card. Try again.' };
}

export async function readCard(store, id) {
  if (!isCardId(id)) return null;
  const raw = await store.get('card:' + id);
  if (!raw) return null;
  try { const r = JSON.parse(raw); return { design: r.d, params: r.p, h: r.h, c: r.c, u: r.u }; } catch { return null; }
}

export async function updateCard(store, id, key, input, ip) {
  const existing = await readCard(store, id);
  if (!existing) return { status: 404, error: 'This card no longer exists.' };
  if (!key || !sameText(await sha256(String(key)), existing.h)) return { status: 403, error: 'This edit link is not valid for this card.' };
  const card = cleanCard(input);
  if (card.error) return { status: 400, error: card.error };
  if (!(await allowed(store, 'update', ip))) return { status: 429, error: 'Too many changes in a short time. Try again in a few minutes.' };
  const record = JSON.stringify({ d: card.design, p: card.params, h: existing.h, c: existing.c, u: Date.now() });
  await store.set('card:' + id, record, { ex: KEEP_SECONDS });
  return { status: 200, id, design: card.design, params: card.params };
}

// ---------- HTTP ----------

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
});

// The /api/cards endpoint. Works with any host that speaks standard Request/Response.
//   GET              -> { enabled }            (does this site have short links?)
//   GET ?id=k7x2mpq  -> { design, params }     (to load a card back into the maker)
//   POST { design, params }                   -> { id, key, url }
//   PUT  ?id=...  { key, design, params }      -> { id, url }
export async function handleCardsApi(request, store, ip) {
  if (!store) return json(503, { enabled: false });
  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  try {
    if (request.method === 'GET') {
      if (!id) return json(200, { enabled: true });
      const card = await readCard(store, id);
      return card ? json(200, { design: card.design, params: card.params }) : json(404, { error: 'This card no longer exists.' });
    }
    if (request.method !== 'POST' && request.method !== 'PUT') return json(405, { error: 'Not allowed.' });
    if (!(request.headers.get('content-type') || '').includes('application/json')) return json(415, { error: 'Send JSON.' });
    const text = await request.text();
    if (text.length > 4096) return json(413, { error: 'That card is too long.' });
    let body;
    try { body = JSON.parse(text); } catch { return json(400, { error: 'Send JSON.' }); }
    const result = request.method === 'POST'
      ? await createCard(store, body, ip)
      : await updateCard(store, id, body.key, body, ip);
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
export async function renderShortCard(request, store, fetchPage) {
  const url = new URL(request.url);
  const id = url.pathname.replace(/^\/c\//, '').replace(/\/$/, '');
  let card = null;
  if (store) { try { card = await readCard(store, id); } catch { card = null; } }
  if (!card) {
    const page = await fetchPage('/404');
    return new Response(await page.text(), { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  const page = await fetchPage('/' + card.design);
  let html = await page.text();
  html = injectMeta(html, buildMetaForCard(url.origin, card.design, card.params, url.origin + '/c/' + id));
  const data = '<meta name="robots" content="noindex">\n<script>window.RATO_CARD = ' +
    JSON.stringify(card.params).replace(/</g, '\\u003c') + ';</script>\n';
  html = html.replace('</head>', data + '</head>');
  // Keep the page's own security headers, and mark the card as private and always fresh.
  const headers = new Headers(page.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  headers.delete('etag');
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', 'no-cache');
  headers.set('X-Robots-Tag', 'noindex');
  return new Response(html, { status: 200, headers });
}
