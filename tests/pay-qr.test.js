import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFonepay, fonepayFor } from '../public/assets/js/pay-qr.js';

// The company's printed Fonepay QR, and the amount-filled copy that paid successfully on 11 December 2026.
const PRINTED = '00020101021126350011fonepay.com071622220500216769715204829953035245802NP5927RATO PANDA DIGITALS PVT LTD6013Biratnagar MP62110707222869363043d3b';
const PAID_RS1 = '00020101021226350011fonepay.com0716222205002167697152048299530352454041.005802NP5927RATO PANDA DIGITALS PVT LTD6013Biratnagar MP62240109RP-TEST010707222869363047b34';

test('builds exactly the amount-filled QR that was paid in real life', () => {
  assert.equal(fonepayFor(PRINTED, { amount: 1, code: 'RP-TEST01' }), PAID_RS1);
});

test('fills the order amount and code; money still goes to the same terminal', () => {
  const qr = fonepayFor(PRINTED, { amount: 299, code: 'RP-K7M2QX' });
  const info = readFonepay(qr);
  assert.equal(info.amount, '299.00');
  assert.equal(info.code, 'RP-K7M2QX');
  assert.equal(info.terminal, '2222050021676971');
  assert.equal(info.name, 'RATO PANDA DIGITALS PVT LTD');
});

test('reads the printed QR and refuses anything that is not a valid Fonepay QR', () => {
  assert.equal(readFonepay(PRINTED).terminal, '2222050021676971');
  assert.equal(readFonepay(PRINTED.slice(0, -1) + 'e'), null, 'wrong checksum');
  assert.equal(readFonepay(PRINTED.replace('fonepay.com', 'fonepay.xyz')), null, 'not Fonepay');
  assert.equal(readFonepay(PRINTED.replace('5303524', '5303356')), null, 'not Nepali rupees');
  assert.equal(readFonepay(''), null);
  assert.equal(readFonepay(undefined), null);
  assert.equal(fonepayFor('nonsense', { amount: 99, code: 'RP-K7M2QX' }), null);
});

test('only whole, positive amounts and real order codes go into a QR', () => {
  for (const amount of [0, -5, 1.5, NaN, 100001]) assert.equal(fonepayFor(PRINTED, { amount, code: 'RP-K7M2QX' }), null, String(amount));
  for (const code of ['', 'rp-k7m2qx', 'RP-K7M2QX<', 'X'.repeat(26)]) assert.equal(fonepayFor(PRINTED, { amount: 99, code }), null, code);
});

test('the Fonepay QR saved in business.json is valid', async () => {
  const fs = await import('node:fs');
  const biz = JSON.parse(fs.readFileSync(new URL('../public/assets/pay/business.json', import.meta.url), 'utf8'));
  if (biz.fonepay) assert.ok(readFonepay(biz.fonepay), 'business.json "fonepay" is not a valid Fonepay QR text');
});
