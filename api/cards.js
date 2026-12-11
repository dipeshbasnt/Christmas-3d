// Vercel Function at /api/cards: saves and updates short card links.
// Needs an Upstash Redis database connected to the project (see README).
import { handleCardsApi, storeFromEnv } from '../lib/cards.js';
import { visitor } from './_visitor.js';
import { paymentsEnabled } from '../lib/orders.js';

const store = storeFromEnv(name => process.env[name], process.env);
const options = { payments: paymentsEnabled(name => process.env[name]) }; // off: every card is free
const handle = request => handleCardsApi(request, store, visitor(request), options);

export const GET = handle;
export const POST = handle;
export const PUT = handle;
