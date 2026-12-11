// Vercel Function at /api/admin: the owner's payment checks (see lib/admin-actions.js).
import { storeFromEnv } from '../lib/cards.js';
import { handleAdminApi } from '../lib/admin-actions.js';
import { visitor } from './_visitor.js';

const env = name => process.env[name];
const store = storeFromEnv(env, process.env);
const handle = request => handleAdminApi(request, store, env, visitor(request));

export const GET = handle;
export const POST = handle;
