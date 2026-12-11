// The visitor's address as Vercel reports it (used only hashed, for rate limits).
export const visitor = request =>
  (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || request.headers.get('x-real-ip') || '';
