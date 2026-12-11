// The admin password, stored only as a salted PBKDF2-SHA-256 hash:
//   pbkdf2-sha256$<iterations>$<salt>$<hash>   (salt and hash in base64url)
import { randomBytes, b64url, fromB64url, sameText } from './crypto-util.js';

const ITERATIONS = 600000;

async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}

export async function hashPassword(password, iterations = ITERATIONS) {
  const salt = randomBytes(16);
  return ['pbkdf2-sha256', iterations, b64url(salt), b64url(await derive(password, salt, iterations))].join('$');
}

export async function verifyPassword(password, stored) {
  const [kind, iter, salt, hash] = String(stored || '').split('$');
  const iterations = Number(iter);
  if (kind !== 'pbkdf2-sha256' || !Number.isInteger(iterations) || iterations < 1000 || !salt || !hash) return false;
  try { return sameText(b64url(await derive(password, fromB64url(salt), iterations)), hash); } catch { return false; }
}
