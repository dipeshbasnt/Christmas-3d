// The owner's admin: login (password + authenticator code), sessions, and the audit log.
// Payment actions are in lib/admin-actions.js.
//
// Settings (environment variables): ADMIN_PASSWORD_HASH (from `npm run admin:setup`),
// ADMIN_TOTP_SECRET (base32, shared with the authenticator app), SESSION_SECRET (random).

import { allowedIn, visitorHash } from './cards.js';
import { randomBytes, b64url, sha256, hmac, sameText } from './crypto-util.js';
import { verifyPassword } from './password.js';
import { checkTotp } from './totp.js';

export const COOKIE = 'rp_admin';
export const SESSION_SECONDS = 8 * 3600;
const COOKIE_PATH = '/api/admin';
const WRONG = 'Those details are not right.';
const AUDIT_KEEP = 1000;

// ---------- Audit log ----------

// Records what happened and when. Visitor addresses are stored hashed only.
export async function audit(store, what, details = {}, ip = '') {
  const entry = { at: Date.now(), what, ...details, by: ip ? await visitorHash(ip) : '' };
  await store.lpush('audit', JSON.stringify(entry));
  await store.ltrim('audit', 0, AUDIT_KEEP - 1);
}

// ---------- Sessions ----------

const sign = async (env, token) => b64url(await hmac('SHA-256', new TextEncoder().encode(env('SESSION_SECRET')), token));
const sessionKey = async token => 'sess:' + (await sha256(token));
const cookieHeader = (value, maxAge) =>
  `${COOKIE}=${value}; Path=${COOKIE_PATH}; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

function readCookie(request) {
  for (const part of (request.headers.get('cookie') || '').split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === COOKIE) return rest.join('=');
  }
  return '';
}

// The session token from a correctly signed cookie, or ''.
async function signedToken(request, env) {
  const [token, sig] = readCookie(request).split('.');
  if (!token || !sig || !env('SESSION_SECRET')) return '';
  return sameText(await sign(env, token), sig) ? token : '';
}

// True for a logged-in owner. Requests that change something must also come from this site
// (Origin) and carry the X-Rato-Admin header, which other sites cannot add to a form post.
export async function requireAdmin(request, store, env) {
  const token = await signedToken(request, env);
  if (!token || !(await store.get(await sessionKey(token)))) return false;
  if (request.method === 'GET' || request.method === 'HEAD') return true;
  return request.headers.get('origin') === new URL(request.url).origin && request.headers.get('x-rato-admin') === '1';
}

// ---------- Login and logout ----------

export async function login(store, env, { password, code } = {}, ip, now = Date.now()) {
  // Per visitor only: a site-wide limit would let any stranger lock the owner out with junk tries.
  // Guessing the password and the authenticator code together is not practical anyway.
  if (!(await allowedIn(store, 'login', ip, 5, 900))) {
    await audit(store, 'login-limited', {}, ip);
    return { status: 429, error: 'Too many tries. Wait 15 minutes and try again.' };
  }
  const passwordOk = await verifyPassword(String(password || ''), env('ADMIN_PASSWORD_HASH'));
  const step = await checkTotp(env('ADMIN_TOTP_SECRET'), String(code || '').trim(), now);
  const lastStep = Number(await store.get('totp:last')) || 0;
  if (!passwordOk || step === null || step <= lastStep) {
    await audit(store, 'login-failed', {}, ip);
    return { status: 401, error: WRONG };
  }
  await store.set('totp:last', String(step), { ex: 600 }); // each code works once
  const token = b64url(randomBytes(32));
  await store.set(await sessionKey(token), '1', { ex: SESSION_SECONDS });
  await audit(store, 'login', {}, ip);
  return { status: 200, cookie: cookieHeader(token + '.' + (await sign(env, token)), SESSION_SECONDS) };
}

// Ends the session on the server, so the cookie stops working even if it was copied.
export async function logout(request, store, env) {
  const [token] = readCookie(request).split('.');
  if (token) await store.del(await sessionKey(token));
  return cookieHeader('', 0);
}
