// Netlify Edge Function: gives each shared card link its own preview
// ("Sarah, Anna sent you a Christmas card") before the page reaches the visitor,
// and serves saved cards at their short address (/c/k7x2mpq).
import { buildMeta, injectMeta } from '../../lib/og.js';
import { renderShortCard, storeFromEnv } from '../../lib/cards.js';
import { paymentsEnabled } from '../../lib/orders.js';

export default async (request, context) => {
  const url = new URL(request.url);

  if (url.pathname.startsWith('/c/')) {
    const store = storeFromEnv(name => Netlify.env.get(name));
    return renderShortCard(request, store, path => fetch(new URL(path, url)), { payments: paymentsEnabled(name => Netlify.env.get(name)) });
  }

  const response = await context.next();
  const type = response.headers.get('content-type') || '';
  if (response.status !== 200 || !type.includes('text/html')) return response;

  const meta = buildMeta(url);
  if (!meta) return response;

  const html = await response.text();
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  return new Response(injectMeta(html, meta), { status: 200, headers });
};

export const config = {
  path: ['/', '/index.html', '/gift', '/gift.html', '/envelope', '/envelope.html', '/globe', '/globe.html', '/tree', '/tree.html', '/doors', '/doors.html', '/c/*']
};
