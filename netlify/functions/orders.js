// Netlify Function at /api/orders: customer side of manual QR payment (see lib/orders.js).
import { storeFromEnv } from '../../lib/cards.js';
import { handleOrdersApi } from '../../lib/orders.js';

export default async (request, context) => {
  const env = name => Netlify.env.get(name);
  return handleOrdersApi(request, storeFromEnv(env), context.ip || '', env);
};

export const config = { path: '/api/orders' };
