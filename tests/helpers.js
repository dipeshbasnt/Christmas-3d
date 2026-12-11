// Shared test helpers for orders and admin tests.
import { memoryStore, createCard } from '../lib/cards.js';

export const ENV = { ADMIN_PASSWORD_HASH: 'set-in-admin-tests', ADMIN_TOTP_SECRET: 'JBSWY3DPEHPK3PXP', SESSION_SECRET: 'test-session-secret-0123456789' };
export const envOf = values => name => values[name];

// A store with one saved card; returns { store, id, key }.
export async function withCard(design = 'tree', params = 'to=Sam', store = memoryStore()) {
  const r = await createCard(store, { design, params }, 'ip');
  return { store, id: r.id, key: r.key };
}

export const jsonRequest = (url, method, body, headers = {}) =>
  new Request(url, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
