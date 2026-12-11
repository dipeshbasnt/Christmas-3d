/*
 * Amount-filled Fonepay QR codes (Rato Panda Digitals).
 *
 * The company's printed Fonepay QR follows the EMV payment-QR format: two-digit tag, two-digit
 * length, value. For each order we copy it, mark it one-time (tag 01 = 12), add the amount
 * (tag 54) and the order code as bill number (tag 62, sub-tag 01), and recompute the checksum.
 * The terminal (tag 26) is never touched, so the money always goes to the company's account.
 * This exact format was paid successfully on 11 December 2026.
 *
 * Used by the card maker in the browser and by the tests; no server is involved.
 */

function crc16(text) { // CRC-16/CCITT-FALSE, as EMV payment QRs use
  let c = 0xffff;
  for (const b of new TextEncoder().encode(text)) {
    c ^= b << 8;
    for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c.toString(16).padStart(4, '0');
}

// Splits "TTLLvalue..." into [tag, value] pairs, or null if it does not add up.
function fields(text) {
  const out = [];
  for (let i = 0; i < text.length;) {
    const tag = text.slice(i, i + 2), len = text.slice(i + 2, i + 4);
    if (!/^\d\d$/.test(tag) || !/^\d\d$/.test(len) || i + 4 + Number(len) > text.length) return null;
    out.push([tag, text.slice(i + 4, i + 4 + Number(len))]);
    i += 4 + Number(len);
  }
  return out;
}
const join = list => list.map(([t, v]) => t + String(v.length).padStart(2, '0') + v).join('');
const byTag = (a, b) => a[0].localeCompare(b[0]);

// Reads a Fonepay QR. Returns its details, or null if it is not a valid Fonepay QR in Nepali rupees.
export function readFonepay(text) {
  if (typeof text !== 'string' || !text.startsWith('000201') || text.length > 512) return null;
  const body = text.slice(0, -4);
  if (!body.endsWith('6304') || crc16(body) !== text.slice(-4).toLowerCase()) return null;
  const list = fields(body.slice(0, -4));
  if (!list) return null;
  const map = new Map(list);
  const account = new Map(fields(map.get('26') || '') || []);
  if (account.get('00') !== 'fonepay.com' || !account.get('07') || map.get('53') !== '524') return null;
  const extra = new Map(fields(map.get('62') || '') || []);
  return { terminal: account.get('07'), name: map.get('59') || '', amount: map.get('54') || '', code: extra.get('01') || '', list };
}

// The printed QR with this order's amount (whole rupees) and order code filled in, or null.
export function fonepayFor(printed, { amount, code }) {
  const qr = readFonepay(printed);
  if (!qr || !Number.isInteger(amount) || amount < 1 || amount > 100000 || !/^[A-Z0-9-]{1,25}$/.test(code || '')) return null;
  const map = new Map(qr.list.filter(([t]) => t !== '63'));
  map.set('01', '12');                     // one-time code
  map.set('54', amount.toFixed(2));        // amount in rupees
  const extra = new Map(fields(map.get('62') || '') || []);
  extra.set('01', code);                   // bill number: the order code
  map.set('62', join([...extra].sort(byTag)));
  const body = join([...map].sort(byTag)) + '6304';
  return body + crc16(body);
}
