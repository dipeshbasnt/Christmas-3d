// Vercel Function at /api/cards: saves and updates short card links.
// Needs an Upstash Redis database connected to the project (see README).
import { handleCardsApi, storeFromEnv } from '../lib/cards.js';

const store = storeFromEnv(name => process.env[name], process.env);
const visitor = request => (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || request.headers.get('x-real-ip') || '';
const handle = request => handleCardsApi(request, store, visitor(request));

export const GET = handle;
export const POST = handle;
export const PUT = handle;
