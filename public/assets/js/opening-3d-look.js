/* The 3D openings' colours, which 3D scenes exist, and when a 3D opening plays.
   No imports, so the site, the tests and the 3D scenes all share this one file. */

const look = (paper, paperDark, wall, metal, metalLight, metalDark, lining, ink) =>
  Object.freeze({ paper, paperDark, wall, metal, metalLight, metalDark, lining, ink });

// paper: the main surface (envelope, wrapping paper, doors, globe base); metal: seal, ribbon, trims.
export const LOOKS = Object.freeze({
  classic: look('#5a1828', '#4b1422', '#4a1422', '#b07a40', '#e2b46e', '#6a4320', '#d9b77c', '#6e2034'),  // burgundy and bronze
  green: look('#1f5a3c', '#184a31', '#12352a', '#c9a24a', '#f2d58a', '#7a5a1e', '#d9b77c', '#1f5a3c'),    // classic green and gold
  red: look('#8e1b24', '#74161e', '#3e0d13', '#c9a24a', '#f2d58a', '#7a5a1e', '#e8cf9a', '#8e1b24'),      // red velvet and gold
  midnight: look('#1a2340', '#141c34', '#0f1528', '#b8bec8', '#f1f4f8', '#6d7480', '#d8dde6', '#1a2340'), // midnight and silver
  gold: look('#1f4a3a', '#183d30', '#14332a', '#c9a24a', '#f2d58a', '#7a5a1e', '#d9b77c', '#1f4a3a'),     // Champagne gold
  silver: look('#22345a', '#1b2a4a', '#16223c', '#b8bec8', '#f1f4f8', '#6d7480', '#d8dde6', '#22345a'),   // Silver frost
  rose: look('#c98f8c', '#b87c7a', '#6e3a40', '#c48a6a', '#f3c9b0', '#7d4a35', '#f0d2c4', '#8a3d4a')      // Rose gold
});

// Each style's own colours when the customer kept "Classic".
const CLASSIC = Object.freeze({ envelope: LOOKS.classic, gift: LOOKS.green, globe: LOOKS.classic, tree: LOOKS.classic, doors: LOOKS.classic });
const CHOSEN = Object.freeze(['red', 'midnight', 'gold', 'silver', 'rose']);

export const STYLES = Object.freeze(Object.keys(CLASSIC));

export const openingLook = (style, theme) =>
  CHOSEN.includes(theme) ? LOOKS[theme] : (STYLES.includes(style) ? CLASSIC[style] : LOOKS.classic);

// The scene file for a style; only the five known styles, so a page can never load anything else.
export const sceneFile = style => (STYLES.includes(style) ? './opening-3d-' + style + '.js' : null);

// The 3D opening plays unless the reader asked for less motion, the card is the maker's live
// preview, or the phone cannot draw 3D. Otherwise the page's own opening plays, as before.
export const want3d = ({ reduced, calm, framed, webgl }) => !reduced && !calm && !framed && webgl;

// If the 3D files take longer than this to arrive (a slow connection), the guest keeps the regular opening:
// they have been looking at it for a while, and swapping it for the 3D one then would be jarring.
export const LATE_MS = 5000;   // the page's object is hidden while waiting, so keep it short
export const tooLate = (started, now) => now - started > LATE_MS;
