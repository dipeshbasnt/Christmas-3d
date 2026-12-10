// Netlify Function at /api/cards: saves and updates short card links.
// Needs an Upstash Redis database; add its URL and token as environment variables (see README).
import { handleCardsApi, storeFromEnv } from '../../lib/cards.js';

export default async (request, context) => {
  const store = storeFromEnv(name => Netlify.env.get(name));
  return handleCardsApi(request, store, context.ip || '');
};

export const config = { path: '/api/cards' };
