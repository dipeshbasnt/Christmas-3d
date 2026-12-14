// Packages and prices: the one copy of these rules. The server imports it (lib/plans.js) and decides
// every price from what is saved on a card; the card maker imports it only to show prices.

// 'invite' (Rs 299) is no longer sold: invitation details are free. It stays so cards already paid at that price
// keep everything included.
export const PLANS = { free: 0, greeting: 99, invite: 299 }; // rupees
export const ORDER = ['free', 'greeting', 'invite'];
export const PLAN_NAMES = { free: 'Free card', greeting: 'Greeting card', invite: 'Invitation' };

const FREE_DESIGN = 'gift';
const FREE_THEMES = ['red', 'midnight']; // the gift box's own colours (plus its standard one)
export const PREMIUM_THEMES = ['gold', 'silver', 'rose']; // Champagne gold, Silver frost, Rose gold: every style
export const LAYOUTS = ['santa']; // card layouts besides the standard one (Classic), all in the Rs 99 package

// Which colour names a card may carry: the gift box's own colours, or a premium one on any style.
export function themeAllowed(design, theme) {
  return PREMIUM_THEMES.includes(theme) || (design === FREE_DESIGN && FREE_THEMES.includes(theme));
}
// Which package a card needs: a paid style, colour or layout costs a greeting card; everything else, invitation
// details included (date, time, details, photo, replies), is free.
export function needsPlan(design, params) {
  const q = new URLSearchParams(params || ''), theme = q.get('theme');
  if (design !== FREE_DESIGN || (theme && !FREE_THEMES.includes(theme)) || LAYOUTS.includes(q.get('layout'))) return 'greeting';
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
// Packages don't stack (one Rs 99 covers every style and colour), so the label is the change from
// what this card costs now: "+Rs 200", "Included" or "Free".
export function priceChange(paid, current, option) {
  const now = owed(paid, current), then = owed(paid, option);
  if (then === 0) return paid ? 'Included' : 'Free';
  return then > now ? '+Rs ' + (then - now) : 'Included';
}
