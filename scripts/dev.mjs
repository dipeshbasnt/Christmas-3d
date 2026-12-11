// Local preview server that behaves like the live hosts:
// short addresses (/gift), old-address redirects, security headers and personalised link previews.
// Usage: npm run dev   (then open http://localhost:8080)
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMeta, injectMeta } from '../lib/og.js';
import { handleCardsApi, renderShortCard, storeFromEnv, memoryStore } from '../lib/cards.js';
import { handleOrdersApi, paymentsEnabled } from '../lib/orders.js';
import { handleAdminApi } from '../lib/admin-actions.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'public');
const vercel = JSON.parse(await fs.readFile(path.join(root, 'vercel.json'), 'utf8'));
const PORT = Number(process.env.PORT) || 8080;

// Short links: a real Upstash database if its details are set (for example in .env),
// otherwise a temporary one in memory that is emptied when the server stops.
try { process.loadEnvFile(path.join(root, '.env')); } catch {}
const realStore = storeFromEnv(name => process.env[name]);
const store = realStore || memoryStore();

const env = name => process.env[name];
const cardOptions = { payments: paymentsEnabled(env) }; // off: every card is free, as on a site without payments
const API = {
  '/api/cards': (request, ip) => handleCardsApi(request, store, ip, cardOptions),
  '/api/orders': (request, ip) => handleOrdersApi(request, store, ip, env),
  '/api/admin': (request, ip) => handleAdminApi(request, store, env, ip)
};

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg',
  '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json'
};

// vercel.json patterns are simple here: "/(.*)", "/(a|b)", "/assets/(x|y)/(.*)".
const matches = (source, p) => new RegExp('^' + source + '$').test(p);

function headersFor(p) {
  const out = {};
  for (const rule of vercel.headers) if (matches(rule.source, p)) for (const h of rule.headers) out[h.key] = h.value;
  delete out['Strict-Transport-Security']; // not meaningful on http://localhost
  return out;
}

async function resolveFile(p) {
  const safe = path.normalize(decodeURIComponent(p)).replace(/^(\.\.[/\\])+/, '');
  const candidates = safe.endsWith('/') ? [path.join(safe, 'index.html')] : [safe, safe + '.html'];
  for (const c of candidates) {
    const full = path.join(pub, c);
    if (!full.startsWith(pub)) continue;
    try { if ((await fs.stat(full)).isFile()) return full; } catch {}
  }
  return null;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost:' + PORT));
  const p = url.pathname;

  const redirect = vercel.redirects.find(r => r.source === p);
  if (redirect) {
    res.writeHead(301, { Location: redirect.destination + url.search });
    return res.end();
  }
  if (vercel.cleanUrls && p.endsWith('.html') && p !== '/index.html') {
    res.writeHead(308, { Location: p.slice(0, -5) + url.search });
    return res.end();
  }

  const api = API[p];
  if (api) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const request = new Request(url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined });
    return send(res, await api(request, req.socket.remoteAddress));
  }
  if (p.startsWith('/c/')) {
    const page = async name => {
      const f = await resolveFile(name);
      const html = await fs.readFile(f || path.join(pub, '404.html'), 'utf8');
      return new Response(injectMeta(html, buildMeta(new URL(name, url))), { headers: headersFor(name) });
    };
    return send(res, await renderShortCard(new Request(url), store, page, cardOptions));
  }

  const file = await resolveFile(p);
  const headers = headersFor(p);
  if (!file) {
    const body = await fs.readFile(path.join(pub, '404.html'));
    res.writeHead(404, { ...headers, 'Content-Type': TYPES['.html'] });
    return res.end(body);
  }
  const ext = path.extname(file);
  let body = await fs.readFile(file);
  if (ext === '.html') body = injectMeta(body.toString('utf8'), buildMeta(url));
  res.writeHead(200, { 'Cache-Control': 'no-cache', ...headers, 'Content-Type': TYPES[ext] || 'application/octet-stream' });
  res.end(body);
});

async function send(res, response) {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

server.listen(PORT, () => {
  console.log('Christmas cards running at http://localhost:' + PORT);
  console.log(realStore ? 'Short links: saved in your Upstash database' : 'Short links: kept in memory (lost when the server stops)');
});
