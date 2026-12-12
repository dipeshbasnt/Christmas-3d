// Packages and prices: the one copy of these rules. The server imports it (lib/plans.js) and decides
// every price from what is saved on a card; the card maker imports it only to show prices.

export const PLANS = { free: 0, greeting: 99, invite: 299 }; // rupees
export const ORDER = ['free', 'greeting', 'invite'];
export const PLAN_NAMES = { free: 'Free card', greeting: 'Greeting card', invite: 'Invitation' };

const FREE_DESIGN = 'gift';
const FREE_THEMES = ['red', 'midnight']; // the gift box's own colours (plus its standard one)
export const PREMIUM_THEMES = ['gold', 'silver', 'rose']; // Champagne gold, Silver frost, Rose gold: every style

// Which colour names a card may carry: the gift box's own colours, or a premium one on any style.
export function themeAllowed(design, theme) {
  return PREMIUM_THEMES.includes(theme) || (design === FREE_DESIGN && FREE_THEMES.includes(theme));
}
const INVITE_FIELDS = ['date', 'time', 'photo', 'wa', 'mail', 'l1', 'l2', 'l3', 'l4', 'v1', 'v2', 'v3', 'v4']; // anything that makes it an invitation

// Which package a card needs: invitation features, then any paid style or colour, else free.
export function needsPlan(design, params) {
  const p = new URLSearchParams(params || '');
  if (INVITE_FIELDS.some(k => p.get(k))) return 'invite';
  const theme = p.get('theme');
  if (design !== FREE_DESIGN || (theme && !FREE_THEMES.includes(theme))) return 'greeting';
  return 'free';
}

const rank = plan => (plan ? ORDER.indexOf(plan) : 0);

// Does what was paid (null: nothing yet) cover what the card needs?
export const covers = (paid, needed) => rank(paid) >= rank(needed);

// Rupees still owed to move from what was paid to what is needed.
export const owed = (paid, needed) => Math.max(0, PLANS[needed] - PLANS[paid || 'free']);

// The higher of two packages.
export const higher = (a, b) => (rank(a) >= rank(b) ? a : b);

// What choosing an option does to the total, for the label next to it in the card maker.
// Packages don't stack (Rs 299 covers every style, colour and extra), so the label is the change from
// what this card costs now: "+Rs 200", "Included" or "Free".
export function priceChange(paid, current, option) {
  const now = owed(paid, current), then = owed(paid, option);
  if (then === 0) return paid ? 'Included' : 'Free';
  return then > now ? '+Rs ' + (then - now) : 'Included';
}
