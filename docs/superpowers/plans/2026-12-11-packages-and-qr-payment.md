# Packages and Manual QR Payment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Charge per card (Free / Rs 99 Greeting / Rs 299 Invitation) by manual QR payment that the owner approves on a private, securely logged-in admin page.

**Architecture:** Logic lives in small `lib/` modules that take a `store` (Upstash Redis or the in-memory store) and standard `Request`/`Response`, wrapped by thin Vercel (`api/`), Netlify (`netlify/functions/`) and dev-server (`scripts/dev.mjs`) entry points, exactly like `/api/cards` today. The server decides each card's price from its saved contents and decides what guests see when rendering `/c/<id>`. Static pages (`public/`) get a payment panel in the maker, a status script on the card pages, an admin page and an "almost ready" page.

**Tech Stack:** Plain ES modules, Web Crypto (`crypto.subtle`, PBKDF2, HMAC-SHA1/SHA-256), Upstash Redis REST, `node --test`. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-11-packages-and-qr-payment-design.md`

## Global Constraints

- No new npm dependencies; no build step. Code must run on Node 22, Vercel (Node and Edge), Netlify Functions, and `npm run dev`.
- Do not commit or push. The owner commits from VS Code. Each task ends with `npm test` passing instead.
- Prices: Free Rs 0, Greeting Rs 99, Invitation Rs 299, Business Rs 1,499 ("Order on WhatsApp", not sold online).
- Order codes look like `RP-` + 6 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, random (not sequential).
- Orders expire 24 hours after creation. Admin sessions last 8 hours. PBKDF2 at least 600,000 iterations. Audit log keeps the last 1,000 entries.
- Transaction IDs: letters, digits and dashes only, 4 to 40 characters, compared upper-cased.
- Login limits: 5 attempts per visitor per 15 minutes, 20 attempts per hour in total. Same error message for every wrong detail: "Those details are not right."
- Customer copy: "We are checking your payment. This usually takes under 30 minutes between 8 am and 10 pm." and free-card mark "Made with Rato Panda. Make yours free."
- Settings (environment variable names): `ADMIN_PASSWORD_HASH`, `ADMIN_TOTP_SECRET`, `SESSION_SECRET`. If any is missing, `/api/orders` answers 503 `{ enabled: false }` and the maker shows the old "Create my card link" flow for every card.
- Visitor addresses are only ever stored hashed (reuse the `sha256('rato:' + ip)` pattern in `lib/cards.js`).
- Never store customer names, phone numbers or emails beyond the card's own details. No file uploads anywhere.
- Guests never see prices or payment screens.

## Review Focus

1. A customer edits an already-paid card into a more expensive package and does not pay: guests must keep seeing the last paid version, never the new one and never "almost ready". (Task 3 test `edited paid card falls back to last paid version`.)
2. The same transaction ID typed into two different orders: only the first approval succeeds; the second fails with "This transaction ID was already used." (Task 6 test `a transaction id unlocks only one order`.)
3. The owner presses Approve twice, or the network drops half way: the second approval must succeed without double effects. (Task 6 test `approving twice is safe`.)
4. A customer pays the Greeting price, then edits back to a free gift card: nothing is owed and no order can be created. (Task 4 test `nothing owed means no order`.)
5. Cards saved before this change (no `t` field) keep showing in full. (Task 3 test `old cards count as fully paid`.)

---

### Task 1: Store list commands and a general rate limit

**Files:**
- Modify: `lib/cards.js` (`storeFromEnv`, `memoryStore`, `allowed`)
- Test: `tests/cards.test.js`

**Interfaces:**
- Produces: store methods `lpush(key, value)`, `lrange(key, start, stop) -> string[]`, `lrem(key, value) -> number` (removes all matches), `ltrim(key, start, stop)`, `del(key)`; and `export async function allowedIn(store, action, ip, limit, seconds) -> boolean` (fixed window of `seconds`). `allowed(store, action, ip)` keeps its behaviour by calling `allowedIn(..., LIMITS[action], 3600)`.

- [ ] **Step 1: Write the failing tests** in `tests/cards.test.js`:

```js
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
```

- [ ] **Step 2: Run** `npm test` — expected FAIL: `s.lpush is not a function` / `allowedIn` not exported.
- [ ] **Step 3: Implement.** Redis: `LPUSH`, `LRANGE`, `LREM key 0 value`, `LTRIM`, `DEL`. Memory store: lists as arrays, `lpush` adds to the front. `lrange` with Redis-style negative `stop`.
- [ ] **Step 4: Run** `npm test` — expected all pass.

---

### Task 2: Package rules

**Files:**
- Create: `lib/plans.js`
- Test: `tests/plans.test.js`

**Interfaces:**
- Produces:
  - `export const PLANS = { free: 0, greeting: 99, invite: 299 }` (rupees) and `export const ORDER = ['free', 'greeting', 'invite']`.
  - `export function needsPlan(design: string, params: string) -> 'free'|'greeting'|'invite'`
  - `export function covers(paid: string|null, needed: string) -> boolean` (`paid` null means nothing paid; free is covered by anything including null)
  - `export function owed(paid: string|null, needed: string) -> number` (rupees, never negative)

Rules: `invite` if params have any of `date`, `l1`, `photo`, `wa`, `mail`; else `greeting` if `design !== 'gift'` or `theme` is set to a value other than `red`/`midnight`; else `free`.

- [ ] **Step 1: Write the failing tests**:

```js
import { needsPlan, covers, owed, PLANS } from '../lib/plans.js';
test('price follows what is on the card', () => {
  assert.equal(needsPlan('gift', 'to=Sam&msg=Hi&note=Love&from=Mum'), 'free');
  assert.equal(needsPlan('gift', 'to=Sam&theme=midnight'), 'free');
  assert.equal(needsPlan('tree', 'to=Sam'), 'greeting');
  assert.equal(needsPlan('gift', 'to=Sam&date=2026-12-24'), 'invite');
  assert.equal(needsPlan('doors', 'to=Sam&l1=Place&v1=Home'), 'invite');
  assert.equal(needsPlan('gift', 'to=Sam&wa=9779800000000'), 'invite');
});
test('covers and owed', () => {
  assert.equal(covers(null, 'free'), true);
  assert.equal(covers(null, 'greeting'), false);
  assert.equal(covers('greeting', 'invite'), false);
  assert.equal(covers('invite', 'greeting'), true);
  assert.equal(owed(null, 'greeting'), 99);
  assert.equal(owed('greeting', 'invite'), 200);
  assert.equal(owed('invite', 'greeting'), 0);
  assert.equal(PLANS.invite, 299);
});
```

- [ ] **Step 2: Run** `npm test` — expected FAIL: cannot find `lib/plans.js`.
- [ ] **Step 3: Implement** `lib/plans.js`.
- [ ] **Step 4: Run** `npm test` — expected pass.

---

### Task 3: Paid state on cards and what guests see

**Files:**
- Modify: `lib/cards.js` (`createCard`, `readCard`, `updateCard`, `renderShortCard`; new `markPaid`, `newEditKey`)
- Create: `public/pending.html` (no prices; heading "This card is almost ready", one line "Check back soon, or ask the person who sent it.", site fonts and colours, `noindex`)
- Test: `tests/cards.test.js`

**Interfaces:**
- Consumes: `needsPlan`, `covers` from Task 2.
- Produces:
  - Record fields: `t` (`'free'|'greeting'|'invite'|null`, the package paid), `pp` (`{ d, p }|null`, last version covered by `t`). `readCard` returns them as `paid` and `lastPaid`. A record without `t` (saved before this change) reads as `paid: 'invite'`, `lastPaid: { d, p }`.
  - `createCard`: sets `t = null`, and `pp = { d, p }` when `needsPlan` is `free`, else `null`.
  - `updateCard`: when the new version is covered by `t`, sets `pp` to it; otherwise keeps `pp`.
  - `export async function markPaid(store, id, plan) -> boolean`: raises `t` to `plan` (never lowers), and sets `pp` to the current version if now covered. Safe to repeat.
  - `export async function newEditKey(store, id) -> string|null`: replaces `h` with the hash of a new random key and returns the key; `null` if the card does not exist.
  - `renderShortCard` shows: current version if covered by `t`; else `pp` if set; else `/pending` page (status 200, `noindex`, `no-store`). It injects `window.RATO_STATUS = 'free'` when the shown version needs only `free` and `t` is not `greeting`/`invite`, otherwise `'paid'`, next to the existing `window.RATO_CARD`. The link preview uses the shown version.

- [ ] **Step 1: Write the failing tests** (names fixed; use `memoryStore`, `renderShortCard` with the existing `page()` helper):
  - `new free card shows with the free mark` — create gift card `to=Sam`; render contains `window.RATO_STATUS = "free"`.
  - `unpaid greeting card shows the almost ready page` — create `tree` card; render HTML equals the `/pending` page body (fetchPage called with `/pending`).
  - `paid card shows in full` — create `tree` card, `markPaid(store, id, 'greeting')`; render fetches `/tree` and contains `window.RATO_STATUS = "paid"`.
  - `edited paid card falls back to last paid version` — create `tree` `to=Sam`, `markPaid` greeting, update to add `date=2026-12-24`; render still contains `to=Sam` params without `date`.
  - `old cards count as fully paid` — `store.set('card:abcdefg', JSON.stringify({ d: 'doors', p: 'to=Sam&date=2026-12-24', h: 'x', c: 1, u: 1 }))`; render fetches `/doors` and contains `"paid"`.
  - `markPaid never lowers` — `markPaid` invite then greeting; `readCard(...).paid === 'invite'`.
  - `new edit key replaces the old one` — `newEditKey` returns key k2; `updateCard` with the old key gives 403, with k2 gives 200.
- [ ] **Step 2: Run** `npm test` — expected these 7 fail.
- [ ] **Step 3: Implement** the changes and `public/pending.html`. Add `'/pending'` to nothing else (it is only served through `renderShortCard`, but it may exist as a static file).
- [ ] **Step 4: Run** `npm test` — expected all pass, including the existing card tests.

---

### Task 4: Customer orders API

**Files:**
- Create: `lib/orders.js`, `api/orders.js`, `netlify/functions/orders.js`
- Modify: `scripts/dev.mjs` (route `/api/orders` like `/api/cards`)
- Test: `tests/orders.test.js`

**Interfaces:**
- Consumes: `readCard`, `allowedIn`, store lists (Tasks 1, 3); `needsPlan`, `owed` (Task 2).
- Produces:
  - Storage: `order:<code>` = JSON `{ code, card, plan, amount, status: 'pending'|'submitted'|'approved'|'rejected', txn, reason, created, submitted, decided, snapshot: { d, p } }`, expiry 24 h while pending/submitted, 400 days once decided. `order-for:<cardId>` = open order code (24 h). List `orders:submitted` holds codes waiting for the owner.
  - `export async function createOrder(store, { id, key }, ip, now = Date.now()) -> { status, order?|error? }` — 403 wrong key; 409 `"Nothing to pay for this card."` when `owed` is 0; returns the existing open order for the card if its amount and plan still match, else a new one.
  - `export async function submitOrder(store, { code, key, txn }, ip, now) -> { status, order?|error? }` — validates txn format (400 `"Check the transaction ID. Use only letters, numbers and dashes."`), key, not expired (410 `"This order has expired. Start a new payment."`), status pending or submitted; stores upper-cased txn; status `submitted`; `lpush('orders:submitted', code)` once.
  - `export async function orderStatus(store, { code, key }) -> { status, order?|error? }`
  - `export function publicOrder(order) -> { code, plan, amount, status, reason, expires }` (what the customer sees).
  - `export async function handleOrdersApi(request, store, ip, env) -> Response` — `POST /api/orders {id,key}`, `PUT /api/orders {code,key,txn}`, `GET /api/orders?code=&key=` (key sent in header `X-Card-Key`, never in the URL); 503 `{ enabled:false }` when settings are missing (`env('ADMIN_PASSWORD_HASH')` etc.); limits: create 30/hour, submit 20/hour, status 600/hour per visitor; answers `Cache-Control: no-store`.
  - Key check: the order's card must accept the key (same `sha256` compare as `updateCard`).

- [ ] **Step 1: Write the failing tests** (names fixed):
  - `creates one order per card with the right amount` — tree card → `amount 99`, `plan 'greeting'`, code matches `/^RP-[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/`; second call returns same code.
  - `nothing owed means no order` — free gift card → 409; tree card marked paid greeting then edited back to gift → 409.
  - `wrong key cannot order or read` — 403 for createOrder and orderStatus.
  - `submitting a transaction id` — `' ab-12cd '` is trimmed and upper-cased to `AB-12CD`, status `submitted`, `lrange('orders:submitted')` contains the code once after two submits; `'12 34'` and `'<b>'` give 400.
  - `expired orders cannot be submitted` — create with `now`, submit with `now + 24*3600e3 + 1` → 410.
  - `API keeps the key out of the address` — GET with `?key=` and no header → 403.
- [ ] **Step 2: Run** `npm test` — expected FAIL (module missing).
- [ ] **Step 3: Implement** `lib/orders.js` and the three wrappers (Vercel `export const GET/POST/PUT`, Netlify `config.path = '/api/orders'`, dev route).
- [ ] **Step 4: Run** `npm test` — expected pass.

---

### Task 5: Admin login (password, authenticator code, session)

**Files:**
- Create: `lib/password.js`, `lib/totp.js`, `lib/admin.js` (login, logout, session check, audit)
- Test: `tests/admin-auth.test.js`

**Interfaces:**
- Produces:
  - `export async function hashPassword(pw, iterations = 600000) -> string` formatted `pbkdf2-sha256$<iterations>$<saltB64url>$<hashB64url>`; `export async function verifyPassword(pw, stored) -> boolean` (constant-time compare).
  - `export function base32Decode(s) -> Uint8Array`, `export function randomBase32(bytes = 20) -> string`, `export async function totpAt(secretBytes, step) -> string` (6 digits, HMAC-SHA1, 30 s), `export async function checkTotp(secretB32, code, now = Date.now()) -> number|null` (accepts steps −1, 0, +1; returns the matched step).
  - `export async function audit(store, what, details = {}, ip = '')` — `lpush('audit', JSON.stringify({ at, what, ...details, by: hashedIp }))`, `ltrim('audit', 0, 999)`.
  - `export async function login(store, env, { password, code }, ip, now) -> { status, cookie?|error? }` — limits (5 per visitor per 15 min, 20 per hour total); verify password and TOTP; reject a step ≤ stored `totp:last`; on success store `totp:last`, create `sess:<sha256(token)>` (8 h), audit `login`; on failure audit `login-failed`. Cookie: `rp_admin=<token>.<hmacSHA256(token, SESSION_SECRET) b64url>; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=28800`.
  - `export async function requireAdmin(request, store, env) -> boolean` — valid signature, session exists; for any non-GET request also `Origin === new URL(request.url).origin` and header `X-Rato-Admin: 1`.
  - `export async function logout(request, store) -> cookie string` clearing the cookie and deleting the session.

- [ ] **Step 1: Write the failing tests** (names fixed):
  - `totp matches the RFC 6238 test vector` — secret bytes = ASCII `12345678901234567890`, step `Math.floor(59/30)` → `'287082'`.
  - `password hash round trip` — `hashPassword('correct horse', 1000)` starts with `pbkdf2-sha256$1000$`; verify true for same, false for `'Correct horse'`.
  - `login needs both the password and a fresh code` — wrong password → 401 `"Those details are not right."`; wrong code → same message; right both → 200 with cookie containing `HttpOnly`, `Secure`, `SameSite=Strict`; same code again → 401.
  - `login attempts are limited` — 6th attempt from one visitor in 15 min → 429 even with right details.
  - `admin requests need session, origin and header` — POST with valid cookie but `Origin: https://evil.example` → false; missing `X-Rato-Admin` → false; all present → true; after `logout` → false.
  - `audit keeps the last 1000 entries` — 1005 `audit` calls → `lrange` length 1000; no entry contains the raw ip.
- [ ] **Step 2: Run** `npm test` — expected FAIL.
- [ ] **Step 3: Implement.** Tests pass `env` as a function returning values made by `hashPassword(..., 1000)` and `randomBase32()` so they stay fast.
- [ ] **Step 4: Run** `npm test` — expected pass.

---

### Task 6: Admin actions, routes and headers

**Files:**
- Modify: `lib/admin.js` (actions and `handleAdminApi`)
- Create: `api/admin.js`, `netlify/functions/admin.js`
- Modify: `scripts/dev.mjs` (route `/api/admin`), `vercel.json`, `netlify.toml`, `public/robots.txt`
- Test: `tests/admin-actions.test.js`, `tests/og.test.js` (headers agree test keeps passing)

**Interfaces:**
- Consumes: Tasks 1, 3 (`markPaid`, `newEditKey`), 4 (order storage), 5 (`requireAdmin`, `audit`, `login`, `logout`).
- Produces:
  - `export async function approveOrder(store, code, ip, now) -> { status, order?|error? }` — order must be `submitted` (or already `approved`, then return it: repeatable) and not expired; `store.set('txn:' + txn, code, { nx: true, ex: 400 days })`; if it fails and the stored value ≠ `code` → 409 `"This transaction ID was already used."`; then `markPaid(store, order.card, order.plan)`, status `approved`, `decided`, `lrem('orders:submitted', code)`, `lpush('orders:done', code)` + `ltrim 0 499`, delete `order-for:<card>`, audit `approve`.
  - `export async function rejectOrder(store, code, reason, ip, now)` — reason 1–120 chars required; status `rejected`; remove from submitted list; audit `reject`.
  - `export async function findOrder(store, q) -> order|null` — `q` is an order code or a transaction ID.
  - `handleAdminApi(request, store, env, ip)` routes: `POST /api/admin/login`, `POST /api/admin/logout`, `GET /api/admin/orders?list=submitted|done`, `POST /api/admin/approve {code}`, `POST /api/admin/reject {code,reason}`, `GET /api/admin/find?q=`, `POST /api/admin/new-link {code}` (returns `{ editUrl }` built as `origin + '/?edit=' + card + '#' + key`, audit `new-link`), `GET /api/admin/audit`. Everything except login needs `requireAdmin`. All answers `Cache-Control: no-store`, `X-Robots-Tag: noindex`.
  - Headers in both `vercel.json` and `netlify.toml` for `/admin` and `/api/(admin|orders)(.*)`: `X-Frame-Options: DENY`, `Cache-Control: no-store`, `X-Robots-Tag: noindex`. `robots.txt`: `Disallow: /admin`.

- [ ] **Step 1: Write the failing tests** (names fixed):
  - `approving unlocks the card` — tree card, order, submit `TX1`, approve → card `paid === 'greeting'`, render shows `"paid"`, order not in `orders:submitted`.
  - `a transaction id unlocks only one order` — two cards, both submit `TX9`; approve first → 200; approve second → 409 `"This transaction ID was already used."`.
  - `approving twice is safe` — approve same order twice → both 200, `orders:done` contains code once.
  - `expired or pending orders cannot be approved` — pending (no txn) → 409; submitted but past 24 h → 410.
  - `reject needs a reason and tells the customer` — empty reason → 400; with reason → `orderStatus` shows `status 'rejected'` and the reason.
  - `admin api refuses without a session` — `GET /api/admin/orders` without cookie → 401; `POST /api/admin/approve` with cookie but wrong origin → 403.
  - `new edit link replaces the old key` — via API with a session: old key gets 403 on `PUT /api/cards`, response `editUrl` contains `/?edit=<id>#`.
- [ ] **Step 2: Run** `npm test` — expected FAIL.
- [ ] **Step 3: Implement**, add the wrappers, dev route (`p === '/api/admin' || p.startsWith('/api/admin/')`), headers and robots line.
- [ ] **Step 4: Run** `npm test` — expected all pass (including "Netlify and Vercel settings agree").

---

### Task 7: Admin setup script

**Files:**
- Create: `scripts/admin-setup.mjs`
- Modify: `package.json` (`"admin:setup": "node scripts/admin-setup.mjs"`), `.env.example` (the three names, empty), `README.md` (a "Payments" section: how to run setup, where to paste the values, how to replace the QR image)

**Interfaces:**
- Consumes: `hashPassword` (Task 5), `randomBase32` (Task 5), `public/assets/js/qr.js` via `createRequire` (`module.exports` = `RatoQR`, `RatoQR.encode(text) -> { size, get(x,y) }`).
- Produces: a script that asks for the password twice with hidden input (minimum 12 characters), prints `ADMIN_PASSWORD_HASH=…`, `ADMIN_TOTP_SECRET=…`, `SESSION_SECRET=…` (32 random bytes, base64url), and draws the `otpauth://totp/Rato%20Panda%20Admin?secret=<S>&issuer=Rato%20Panda` QR code in the terminal with `█`/space blocks (two characters per module, 4-module white border). Nothing is written to disk.

- [ ] **Step 1:** Implement the script.
- [ ] **Step 2: Verify** by running `printf 'test-password-123\ntest-password-123\n' | npm run admin:setup` (hidden input falls back to plain stdin when not a TTY): expected three lines starting with the three names and a block QR; scanning it with an authenticator app shows "Rato Panda".
- [ ] **Step 3: Verify** the printed hash works: `node -e "import('./lib/password.js').then(m=>m.verifyPassword('test-password-123', process.argv[1]).then(console.log))" '<hash>'` → `true`.

---

### Task 8: Admin page

**Files:**
- Create: `public/admin.html` (inline CSS and JS, site fonts, dark green theme like the maker)

**Interfaces:**
- Consumes: `/api/admin/*` routes from Task 6. Every non-GET fetch sends `X-Rato-Admin: 1` and `credentials: 'same-origin'`.

Screens and behaviour:
- **Login:** password field (`autocomplete="current-password"`), 6-digit code field (`inputmode="numeric" autocomplete="one-time-code"`), "Log in". Shows the server's error text.
- **Waiting:** list of submitted orders, newest first: code, amount (`Rs 99`), package, transaction ID, submitted time ("12 min ago"). Refreshes every 20 s while visible; tab title `(3) Payments to check` when there are orders.
- **Approve:** opens a confirm dialog: "Did you find Rs 99 with code RP-XXXXXX and transaction ID … in the company's bank or wallet app?" Buttons "Yes, approve" / "Cancel".
- **Reject:** reason field with quick choices "We could not find this payment", "The amount is different", "The code was missing"; required.
- **Find and help:** search box (order code or transaction ID) showing the order and a "Make a new edit link" button, which shows the link once with a Copy button and the note "The old edit link stops working."
- **History** (last 50 decided orders) and **Activity** (audit log, newest first).
- "Log out" button. On any 401 the page returns to the login screen.
- All server text is inserted with `textContent`, never `innerHTML`.

- [ ] **Step 1:** Build the page.
- [ ] **Step 2: Verify** with `npm run dev` and a `.env` holding test values from Task 7: log in, see an order created in Task 10's flow (or by `curl`), approve it, find it, make a new link, log out. No console errors; at 375 px no sideways scrolling.

---

### Task 9: Free mark and preview ribbon on card pages

**Files:**
- Create: `public/assets/js/card-status.js`
- Modify: `public/gift.html`, `envelope.html`, `globe.html`, `tree.html`, `doors.html` (add `<script src="/assets/js/card-status.js" defer></script>` before `</body>`; style hooks only if needed)

**Interfaces:**
- Consumes: `window.RATO_STATUS` (Task 3), `window.RATO_CARD`.

Behaviour:
- `RATO_STATUS === 'free'`: adds, after the card's existing actions, a small line "Made with Rato Panda. Make yours free." linking to `/`.
- No `RATO_CARD` (hand-typed address) and not inside a same-origin frame (`window.top !== window.self` and `window.parent.location.origin === location.origin`): adds a diagonal "Preview" ribbon across the card (`aria-hidden="true"`, does not block taps) and a visually hidden "Preview" note for screen readers.
- `RATO_STATUS === 'paid'`: nothing.
- The existing "Make your own card" link stays.

- [ ] **Step 1:** Implement the script and add it to the five pages.
- [ ] **Step 2: Verify** in the browser: `/gift?to=Sam` shows the ribbon; the maker's live preview shows none; a free short link shows the mark; a paid short link shows neither. No console errors.

---

### Task 10: Prices and payment in the maker

**Files:**
- Modify: `public/index.html`
- Create: `public/assets/pay/business.json` (`{ "company": "", "pan": "", "whatsapp": "", "qr": [] }` — owner fills in; `qr` is a list of `{ "label": "Fonepay", "src": "/assets/pay/fonepay.png" }`), and a `README.txt` beside it saying which files to drop in.

**Interfaces:**
- Consumes: `/api/orders` (Task 4), `/api/cards` (existing), `needsPlan`-equivalent rules (copy the three rules into the page as `planFor(design, params)`; the server stays the authority), `business.json`.

Behaviour:
- **Style tiles:** gift tile shows "Free"; the other four show "Rs 99". Invitation fields (date and time, detail lines, photo, replies) show a small "Invitation, Rs 299" label. Nothing is locked; previews work for everything.
- **Business:** a line under the styles: "Sending to 50 or more people from a business? Order the Business package on WhatsApp." linking to `https://wa.me/<whatsapp>` (hidden when `whatsapp` is empty).
- **Send step price line:** "Free card" / "Greeting card, Rs 99, send to as many people as you like" / "Invitation, Rs 299, …"; for an upgrade "Upgrade to Invitation, Rs 200 more".
- **Paying:** if `/api/orders` reports `enabled:false`, keep today's flow unchanged. Otherwise, for a card that owes money, the button reads "Pay Rs 99"; pressing it saves the card (existing `saveNow`) then `POST /api/orders` and opens the payment panel:
  - QR image(s) from `business.json` (tabs when more than one), the amount large, the order code with "Copy" and "Write this code in the remarks", the field "Transaction ID" with hint "Find it in your payment app after paying", button "I have paid".
  - Trust line: company name, "PAN <pan>", WhatsApp link, and "If your card does not work, we fix it or refund you." (each piece hidden when empty).
  - After "I have paid": the checking message (Global Constraints), polling `GET /api/orders` every 20 s while the page is visible. On `approved`: "Paid. Your card is ready to send" and the existing link/QR/WhatsApp area. On `rejected`: the reason and a WhatsApp help link, and the panel lets them submit again.
- **Save this link:** once a card has a link, show the edit link with "Send to myself on WhatsApp" (`https://wa.me/?text=` + edit link), "Copy" and "Bookmark this page" hint.
- **Recent cards:** keep the last 10 `{ id, key, to, design, at }` in `localStorage` key `rato:recent`; when the maker opens without `?edit=`, show "Your recent cards" with links to their edit addresses. "Remove" deletes an entry.
- Order state survives a reload: opening the edit link asks `/api/orders` for the open order (store its code in `rato:recent`).

- [ ] **Step 1:** Implement.
- [ ] **Step 2: Verify** in the browser at 375 px and 1280 px with a `.env` holding Task 7 test values: free gift card → no payment, link has the mark; tree card → Pay Rs 99 → submit `TEST-1` → approve in `/admin` → maker turns to "Paid" within 20 s → guest link shows full card; add a date → "Upgrade to Invitation, Rs 200 more"; reload in the middle of checking → same state. No console errors, no sideways scrolling.

---

### Task 11: Whole-flow check

**Files:**
- Create (scratch, not in the repo): a Playwright script covering Task 10's verification at 320, 375 and 1280 px, plus guest views of free, unpaid, paid and edited-unpaid cards, and the admin flow.
- Modify: `README.md` table of settings (names only).

- [ ] **Step 1:** Run the script against `npm run dev` with test settings — expected no page errors, no overflow, all states as described.
- [ ] **Step 2:** Rerun the existing sweep (`sweep.js`) for the five card pages and the maker — expected no new problems.
- [ ] **Step 3:** `npm test` — expected all pass. Report the list of new untracked files the owner must add to the commit.
