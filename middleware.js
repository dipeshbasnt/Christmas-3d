// Vercel Routing Middleware: gives each shared card link its own preview
// ("Sarah, Anna sent you a Christmas card") before the page reaches the visitor,
// and serves saved cards at their short address (/c/k7x2mpq).
// It fetches the static page once (marked so this middleware lets it through),
// swaps in the preview tags, and returns the result.
import { buildMeta, injectMeta } from './lib/og.js';
import { renderShortCard, storeFromEnv } from './lib/cards.js';
import { paymentsEnabled } from './lib/orders.js';

const PASS = 'x-card-preview-pass';

export const config = {
  matcher: ['/', '/index.html', '/gift', '/envelope', '/globe', '/tree', '/doors', '/c/:id']
};

export default async function middleware(request) {
  if (request.headers.get(PASS)) return; // continue to the static file

  const url = new URL(request.url);
  const fetchPage = path => fetch(new URL(path, url), { headers: { [PASS]: '1', accept: 'text/html' } });

  if (url.pathname.startsWith('/c/')) {
    const store = storeFromEnv(name => process.env[name], process.env);
    return renderShortCard(request, store, fetchPage, { payments: paymentsEnabled(name => process.env[name]) });
  }

  const meta = buildMeta(url);
  if (!meta) return;

  const page = await fetchPage(url.pathname + url.search);
  const type = page.headers.get('content-type') || '';
  if (page.status !== 200 || !type.includes('text/html')) return;

  const html = await page.text();
  const headers = new Headers(page.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  return new Response(injectMeta(html, meta), { status: 200, headers });
}
