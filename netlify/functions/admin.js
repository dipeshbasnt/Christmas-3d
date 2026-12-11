// Netlify Function at /api/admin: the owner's payment checks (see lib/admin-actions.js).
import { storeFromEnv } from '../../lib/cards.js';
import { handleAdminApi } from '../../lib/admin-actions.js';

export default async (request, context) => {
  const env = name => Netlify.env.get(name);
  return handleAdminApi(request, storeFromEnv(env), env, context.ip || '');
};

export const config = { path: '/api/admin' };
