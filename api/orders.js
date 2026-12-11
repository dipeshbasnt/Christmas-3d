// Vercel Function at /api/orders: customer side of manual QR payment (see lib/orders.js).
import { storeFromEnv } from '../lib/cards.js';
import { handleOrdersApi } from '../lib/orders.js';
import { visitor } from './_visitor.js';

const env = name => process.env[name];
const store = storeFromEnv(env, process.env);
const handle = request => handleOrdersApi(request, store, visitor(request), env);

export const GET = handle;
export const POST = handle;
export const PUT = handle;
