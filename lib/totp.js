// Time-based one-time codes (RFC 6238: HMAC-SHA1, 30-second steps, 6 digits),
// the codes shown by Google Authenticator, Microsoft Authenticator and similar apps.
import { randomBytes, hmac, sameText } from './crypto-util.js';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_MS = 30000;

export function base32Decode(text) {
  const clean = String(text).toUpperCase().replace(/[\s=]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    const i = ALPHABET.indexOf(ch);
    if (i < 0) throw new Error('Not base32');
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
}

export function base32Encode(bytes) {
  let bits = 0, value = 0, out = '';
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  return bits ? out + ALPHABET[(value << (5 - bits)) & 31] : out;
}

export const randomBase32 = (bytes = 20) => base32Encode(randomBytes(bytes));

export async function totpAt(secretBytes, step) {
  const counter = new Uint8Array(8);
  new DataView(counter.buffer).setBigUint64(0, BigInt(step));
  const mac = await hmac('SHA-1', secretBytes, counter);
  const o = mac[mac.length - 1] & 15;
  const n = ((mac[o] & 127) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3];
  return String(n % 1e6).padStart(6, '0');
}

// Accepts the code for the current step or one step either side (clock drift).
// Returns the matching step, so the caller can refuse a code that was already used.
export async function checkTotp(secretB32, code, now = Date.now()) {
  if (!/^\d{6}$/.test(String(code || ''))) return null;
  let secret;
  try { secret = base32Decode(secretB32); } catch { return null; }
  const step = Math.floor(now / STEP_MS);
  for (const s of [step - 1, step, step + 1]) if (sameText(await totpAt(secret, s), code)) return s;
  return null;
}
