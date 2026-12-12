import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryStore } from '../lib/cards.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { totpAt, checkTotp, randomBase32, base32Decode } from '../lib/totp.js';
import { login, logout, requireAdmin, audit } from '../lib/admin.js';
import { envOf } from './helpers.js';

const STEP = 30000;
async function setup() {
  const secret = randomBase32();
  const env = envOf({ ADMIN_PASSWORD_HASH: await hashPassword('correct horse battery', 1000), ADMIN_TOTP_SECRET: secret, SESSION_SECRET: 'test-session-secret-0123456789' });
  const codeAt = async now => totpAt(base32Decode(secret), Math.floor(now / STEP));
  return { store: memoryStore(), env, codeAt };
}
const cookieOf = setCookie => setCookie.split(';')[0];
const adminReq = (method, cookie, headers = {}) =>
  new Request('https://cards.test/api/admin/orders', { method, headers: { Cookie: cookie, Origin: 'https://cards.test', 'X-Rato-Admin': '1', ...headers } });

test('totp matches the RFC 6238 test vector', async () => {
  const secret = new TextEncoder().encode('12345678901234567890');
  assert.equal(await totpAt(secret, Math.floor(59 / 30)), '287082');
  assert.deepEqual(base32Decode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'), secret);
  assert.equal(await checkTotp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', '287082', 59000), 1);
  assert.equal(await checkTotp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', '287082', 59000 + 5 * STEP), null);
});

test('password hash round trip', async () => {
  const h = await hashPassword('correct horse', 1000);
  assert.match(h, /^pbkdf2-sha256\$1000\$[\w-]+\$[\w-]+$/);
  assert.equal(await verifyPassword('correct horse', h), true);
  assert.equal(await verifyPassword('Correct horse', h), false);
  assert.equal(await verifyPassword('x', 'not-a-hash'), false);
  assert.notEqual(await hashPassword('correct horse', 1000), h, 'each hash has its own salt');
  assert.match(await hashPassword('x'), /^pbkdf2-sha256\$600000\$/);
});

test('login needs both the password and a fresh code', async () => {
  const { store, env, codeAt } = await setup();
  const now = Date.now();
  const code = await codeAt(now);
  const bad1 = await login(store, env, { password: 'wrong', code }, 'ip1', now);
  assert.equal(bad1.status, 401);
  assert.equal(bad1.error, 'Those details are not right.');
  const bad2 = await login(store, env, { password: 'correct horse battery', code: code === '000000' ? '111111' : '000000' }, 'ip1', now);
  assert.equal(bad2.error, 'Those details are not right.');
  const ok = await login(store, env, { password: 'correct horse battery', code }, 'ip1', now);
  assert.equal(ok.status, 200);
  for (const part of ['rp_admin=', 'HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/api/admin', 'Max-Age=28800']) assert.ok(ok.cookie.includes(part), part);
  const again = await login(store, env, { password: 'correct horse battery', code }, 'ip1', now);
  assert.equal(again.status, 401, 'a code works once');
});

test('login attempts are limited', async () => {
  const { store, env, codeAt } = await setup();
  const now = Date.now();
  for (let i = 0; i < 5; i++) await login(store, env, { password: 'wrong', code: '000000' }, 'ip2', now);
  const r = await login(store, env, { password: 'correct horse battery', code: await codeAt(now) }, 'ip2', now);
  assert.equal(r.status, 429);
});

test('admin requests need session, origin and header', async () => {
  const { store, env, codeAt } = await setup();
  const now = Date.now();
  const { cookie } = await login(store, env, { password: 'correct horse battery', code: await codeAt(now) }, 'ip3', now);
  const c = cookieOf(cookie);
  assert.equal(await requireAdmin(adminReq('GET', c), store, env), true);
  assert.equal(await requireAdmin(adminReq('POST', c), store, env), true);
  assert.equal(await requireAdmin(adminReq('POST', c, { Origin: 'https://evil.example' }), store, env), false);
  assert.equal(await requireAdmin(new Request('https://cards.test/api/admin/orders', { method: 'POST', headers: { Cookie: c, Origin: 'https://cards.test' } }), store, env), false);
  assert.equal(await requireAdmin(adminReq('GET', c.slice(0, -2) + 'xx'), store, env), false, 'tampered cookie');
  assert.equal(await requireAdmin(adminReq('GET', ''), store, env), false);
  await logout(adminReq('POST', c), store);
  assert.equal(await requireAdmin(adminReq('GET', c), store, env), false);
});

test('audit keeps the last 1000 entries', async () => {
  const store = memoryStore();
  for (let i = 0; i < 1005; i++) await audit(store, 'test', { n: i }, '9.9.9.9');
  const list = await store.lrange('audit', 0, -1);
  assert.equal(list.length, 1000);
  assert.equal(JSON.parse(list[0]).n, 1004);
  assert.ok(!list.some(e => e.includes('9.9.9.9')));
});

test('junk logins from strangers never lock the owner out', async () => {
  const { store, env, codeAt } = await setup();
  const now = Date.now();
  for (let i = 0; i < 40; i++) await login(store, env, { password: 'wrong', code: '000000' }, 'stranger-' + i, now);
  const r = await login(store, env, { password: 'correct horse battery', code: await codeAt(now) }, 'owner', now);
  assert.equal(r.status, 200);
});
