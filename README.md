# Christmas cards by Rato Panda Digitals

Animated Christmas cards that open like the real thing, plus a card maker for senders.

| Address | What it is |
|---|---|
| `/` | Card maker: pick a style, write the card, then send it as a link, a WhatsApp message or a printable QR card |
| `/c/k7x2mpq` | A saved card at its short link (the style comes from the card) |
| `/gift` | Gift box: the ribbon unties, the lid lifts and the card rises out |
| `/envelope` | Sealed envelope: the wax seal breaks and the invitation slides out |
| `/globe` | Snow globe: shake it and the card rises out of the glass |
| `/tree` | Christmas tree: tap the glowing ornament and it opens in golden light |
| `/doors` | Grand doors: they swing open and the card comes out through the doorway |

Every card has a 3D pop-up scene, a Christmas countdown, music, optional RSVP (WhatsApp or email) and "Add to calendar" for invitations.

## Short, editable links (dynamic QR)

When the site has a database, the maker saves each card and gives it a short link such as `/c/k7x2mpq`. The QR code and WhatsApp message use that short link:

- The QR code stays simple, so it scans easily even when printed small.
- The link looks tidy, and names aren't visible in it.
- The sender gets a **private edit link** (`/?edit=k7x2mpq#…`). Opening it later loads the card back into the maker. **Save changes** updates the card, and the link and printed QR code you already sent show the new version.
- Cards are kept for about 13 months after their last change.
- Each visitor can create 20 cards and make 120 changes per hour.

Without a database (for example on Netlify Drop), the maker falls back to full links that carry the whole card, exactly as before. Those links keep working forever, with nothing stored.

### Set up the database (free)

The database is [Upstash Redis](https://upstash.com/pricing/redis). The free plan gives 256 MB and 500,000 operations a month, which is plenty for many thousands of cards.

**On Vercel:** open your project, go to **Storage**, choose **Create Database**, then **Upstash** (Redis), and connect it to this project. Vercel adds the settings (`KV_REST_API_URL` and `KV_REST_API_TOKEN`) for you. **Redeploy** once so the site picks them up.

**On Netlify:** create a free Redis database at console.upstash.com. Copy its **REST URL** and **REST token**. In Netlify, go to **Site configuration**, then **Environment variables**, and add `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. Then redeploy.

**On your computer:** `npm run dev` keeps short links in memory, and they're lost when it stops. To use your real database locally, copy `.env.example` to `.env` and fill it in. `.env` is never committed.

To check it's working, open `https://your-site/api/cards`. It should say `{"enabled":true}`.

## Project layout

```
public/                  The website (plain HTML, CSS and JavaScript, nothing to build on the host)
  index.html             Card maker
  gift.html, envelope.html, globe.html, tree.html, doors.html   Made from templates/: do not edit by hand
templates/card-page.html The one card page all five styles share: the card, its words, buttons, music, snow
templates/styles/        Only what differs per style: its opening object, colours and timings
  404.html
  assets/                Fonts, music, scripts, icons and link-preview pictures
lib/og.js                Builds each link's preview (title, text and picture)
lib/cards.js             Saves cards for short links, checks edit keys, limits abuse
api/cards.js             Vercel: the /api/cards endpoint
netlify/functions/       Netlify: the same endpoint
netlify/edge-functions/  Netlify: adds the personal preview to each shared link
middleware.js            Vercel: the same, for Vercel
netlify.toml             Netlify settings: short addresses, redirects, security headers
vercel.json              Vercel settings: the same, for Vercel
scripts/dev.mjs          Local server that behaves like the live hosts
scripts/make-og.mjs      Re-creates the preview pictures after a design change
scripts/build-cards.mjs  Builds the five card pages from templates/ (npm run build:cards)
tests/                   Automated checks (npm test)
```

## Run it on your computer

You need [Node.js](https://nodejs.org) 20 or newer. There is nothing to install.

```bash
npm run dev
```

Open http://localhost:8080. The local server gives you the short addresses, the redirects, the security headers and the personal link previews, just like the live site.

```bash
npm test
```

This checks the link previews, the escaping of names, that the preview pictures exist and are small enough for WhatsApp, and that the Netlify and Vercel settings match.

## Put it on GitHub

```bash
git init
git add .
git commit -m "Christmas cards"
git branch -M main
git remote add origin https://github.com/YOUR-ACCOUNT/christmas-cards.git
git push -u origin main
```

## Deploy

Pick one host. Both read their settings from this repository, so there is nothing to configure by hand.

### Netlify

1. Go to app.netlify.com, choose **Add new site**, then **Import an existing project**, and pick the GitHub repository.
2. Leave the build command empty. Netlify reads `netlify.toml`, publishes the `public` folder and runs the edge function.
3. Choose **Deploy**.

Every push to `main` deploys again automatically.

### Vercel

1. Go to vercel.com/new and import the GitHub repository.
2. Set **Framework Preset** to **Other**, and leave the build command empty. Vercel reads `vercel.json` and `middleware.js`.
3. Choose **Deploy**.

### Netlify Drop (drag and drop)

You can still drag the **`public`** folder (not the whole project) onto app.netlify.com/drop. Cards work fully, but links show the general preview ("You have a Christmas card") instead of the personal one, because Drop doesn't run edge functions.

### After the first deploy

- Open a card link on the live site and check that the page source has `og:title` with the person's name.
- Paste a card link into WhatsApp (send it to yourself). It should show the picture and "Sarah, Anna sent you a Christmas card".
- WhatsApp and Facebook keep previews for a while. If you change a preview, test with a new link (for example, change the name).
- To use your own domain, add it in the host's **Domains** settings. The preview pictures follow the domain automatically.

## Packages and payments

Prices (one card, unlimited guests): Free Rs 0 (Gift box in Classic green), Greeting card Rs 99 (any style or wrapping). Invitation details (date, details, photo, replies) are free on any card. The rules live in one file, `public/assets/js/plans.js`, used by both the maker and the server.

Colours: every style has Champagne gold, Silver frost and Rose gold (Greeting card, Rs 99); the gift box also keeps its free Classic green, Red velvet and Midnight. The colour list lives in `public/assets/js/plans.js` (`PREMIUM_THEMES`); the palettes are in `public/assets/js/card-3d.js`, which also tilts the open card with the phone (Android on its own, iPhone after tapping Tilt) and stops for Less motion.

Payment is by your business QR. Each payment gets an order code (for example `RP-K7M2QX`) that the customer writes in the remarks; they then type the transaction ID, and you approve it on `/admin` after you see the money in your bank or wallet app. Until then, guests see the last paid version, or "This card is almost ready".

Turn payments on:

1. Run `npm run admin:setup`. Choose a password (12 characters or more) and scan the QR it shows with an authenticator app (Google Authenticator, Microsoft Authenticator, 2FAS…).
2. Add the three settings it prints to Vercel (Project → Settings → Environment Variables), then redeploy: `ADMIN_PASSWORD_HASH`, `ADMIN_TOTP_SECRET`, `SESSION_SECRET`. Never commit or share them.
3. Put your QR image(s) in `public/assets/pay/` and fill in `public/assets/pay/business.json` (company name, PAN, WhatsApp number, QR list). See `public/assets/pay/README.txt`.
4. Open `/admin`, log in with the password and the 6-digit code.

Without the three settings, payments stay off and every card works as before (free, no prices shown). Short links (Upstash Redis) are needed for payments.

On `/admin`: approve or reject waiting payments, find an order by its code or transaction ID, make a new edit link for a customer who lost theirs, and see the activity log. Each transaction ID can be used once. Sessions last 8 hours.

## Link previews

When a card link is pasted into WhatsApp, iMessage, Telegram, Facebook or Slack, the app shows a preview card before anyone opens it. This makes the link look like a Christmas card rather than a random address.

- Each page carries a general preview between `<!--og:start-->` and `<!--og:end-->`.
- On Netlify and Vercel, `lib/og.js` replaces it for every link, for example:
  - Greeting: **"Sarah, Anna sent you a Christmas card"**, with "A gift is waiting for you. Tap to untie the ribbon and open it."
  - Invitation: **"Sarah, you're invited"**, with "From Anna. Tap to open your invitation." (the event stays a surprise until it is opened)
- Pictures are in `public/assets/og/` (1200 × 630, under 300 KB each). After changing a design, run `npm run dev`, then `node scripts/make-og.mjs` (needs Playwright: `npm i -D playwright && npx playwright install chromium`).

The card maker also sends the link with a short message ("🎄 Sarah, I made you a Christmas card. Tap to open it:") and can download a printable card with the QR code and the person's name.

## Privacy and safety

- No accounts and no tracking. Saved cards hold only what the sender typed. No opens, scans or visitor details are recorded.
- Only someone with the private edit link can change a card. The site stores a fingerprint (hash) of the edit key, never the key itself, and the key sits after `#` so it's never sent to the server in the address.
- To limit abuse, each visitor's address is turned into a one-way hash and counted for one hour, then forgotten.
- With full links (no database), a card's words and any RSVP number or email travel in the link itself.
- Names are cleaned before they go into a preview, and pages show them as plain text only.
- Security headers (in `netlify.toml` and `vercel.json`): a content security policy, `Referrer-Policy: no-referrer` (so names in a link aren't passed to other sites), `nosniff`, and `noindex` on card pages so personal cards stay out of search results.

## Credits

Music: "Jingle Bells" by Kevin MacLeod (incompetech.com), licensed under CC BY 4.0. The credit is shown on every card and must stay there.

Fonts: Cormorant Garamond and Jost (SIL Open Font License), included in `public/assets/fonts`.
