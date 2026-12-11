# Premium 3D feel and wrapping colours (short design)

Status: approved by the owner, 11 December 2026 ("Yes, build option A").

## Why
Cards should feel richer and more premium, like a real card held in the hand, without becoming slow on
ordinary Android phones in Nepal. The owner also asked for more wrapping colours.

## Approaches considered
- **A. Hold it in your hand (chosen):** tilt with the phone, depth layers, moving foil light, paper edge,
  three premium colours. Light, works on all five styles from one shared script.
- B. three.js 3D models: 150 KB+ of code, battery drain, risky on budget phones before Christmas.
- C. Pre-rendered video: large files, the guest's name cannot be inside the video.

## What gets built
1. **Shared script `public/assets/js/card-3d.js`, added to all five card pages.**
   - Feeds the cards' existing tilt values (`--rx`, `--ry`, `--sx` on `#invite`) from the phone's motion
     sensor once the card is open. The cards already draw the shadow, the depth layers and the light
     sheen from these values; the finger drag and mouse tilt they already have keep priority.
   - Relative to how the phone was held when the card opened; the centre drifts slowly so a guest who
     lies down does not get a stuck tilt. Smoothed; the drawing loop stops when the card is still.
   - Android: starts on its own. iPhone: a small "Tilt" button in the corner asks for motion access
     (Apple requires a tap); nothing is asked without that tap.
   - Off with "Less motion", with the phone's reduced-motion setting, and while the page is hidden.
   - Paper edge: a thin darker layer behind the card that shows its thickness when it tilts.
2. **Three premium colours for every style:** Champagne gold (`gold`), Silver frost (`silver`),
   Rose gold (`rose`). Each sets the background, the card's ink colour, the foil metal and, on the gift
   box, the wrapping paper and ribbon. Dark backgrounds keep the light text readable.
   - Priced as Greeting card (Rs 99) on every style. The gift box's Classic green, Red velvet and
     Midnight stay free.
   - One list in `public/assets/js/plans.js` (`PREMIUM_THEMES`, `themeAllowed(design, theme)`), used by
     the price rules, the server's detail cleaning (`lib/cards.js`) and the maker.
3. **Maker:** the colour choice shows for every style ("Wrapping paper" for the gift box, "Colour" for
   the others), with the price shown on the premium chips.

## Not doing
Video, WebGL, changing each style's own opening animation (the card already lifts out with a 3D turn).

## Plan
1. Tests first: `needsPlan` prices premium colours as greeting; `themeAllowed`; the server keeps
   `theme=gold` on every design and drops unknown colours. Then `plans.js` and `lib/cards.js`.
2. `card-3d.js` with sensor tilt, iPhone Tilt button, paper edge and the colour palettes; add to the
   five pages.
3. Maker colour chips for all styles.
4. Check: npm test, page sweep at 320/375/1280 px, simulated motion-sensor tilt, Less motion, speed.
