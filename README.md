# Christmas cards by Rato Panda Digitals

Animated Christmas cards that open like the real thing, plus a card maker for senders.

| Address | What it is |
|---|---|
| `/` | Card maker: pick a style, write the card, then send it as a link, a WhatsApp message or a printable QR card |
| `/gift` | Gift box: the ribbon unties, the lid lifts and the card rises out |
| `/envelope` | Sealed envelope: the wax seal breaks and the invitation slides out |
| `/globe` | Snow globe: shake it and the card rises out of the glass |

Every card has a 3D pop-up scene, a Christmas countdown, music, optional RSVP (WhatsApp or email) and "Add to calendar" for invitations.

Nothing is stored on a server. Everything on a card (names, message, details) travels inside its link.

## Project layout

```
public/                  The website (plain HTML, CSS and JavaScript, no build step)
  index.html             Card maker
  gift.html, envelope.html, globe.html
  404.html
  assets/                Fonts, music, scripts, icons and link-preview pictures
lib/og.js                Builds each link's preview (title, text and picture)
netlify/edge-functions/  Netlify: adds the personal preview to each shared link
middleware.js            Vercel: the same, for Vercel
netlify.toml             Netlify settings: short addresses, redirects, security headers
vercel.json              Vercel settings: the same, for Vercel
scripts/dev.mjs          Local server that behaves like the live hosts
scripts/make-og.mjs      Re-creates the preview pictures after a design change
tests/                   Automated checks (npm test)
```

## Run it on your computer

You need [Node.js](https://nodejs.org) 18 or newer. There is nothing to install.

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

## Link previews

When a card link is pasted into WhatsApp, iMessage, Telegram, Facebook or Slack, the app shows a preview card before anyone opens it. This makes the link look like a Christmas card rather than a random address.

- Each page carries a general preview between `<!--og:start-->` and `<!--og:end-->`.
- On Netlify and Vercel, `lib/og.js` replaces it for every link, for example:
  - Greeting: **"Sarah, Anna sent you a Christmas card"**, with "A gift is waiting for you. Tap to untie the ribbon and open it."
  - Invitation: **"Sarah, you're invited: Christmas Eve dinner"**, with "From Anna. Tap to open your invitation."
- Pictures are in `public/assets/og/` (1200 × 630, under 300 KB each). After changing a design, run `npm run dev`, then `node scripts/make-og.mjs` (needs Playwright: `npm i -D playwright && npx playwright install chromium`).

The card maker also sends the link with a short message ("🎄 Sarah, I made you a Christmas card. Tap to open it:") and can download a printable card with the QR code and the person's name.

## Privacy and safety

- No database, no accounts and no tracking. A card's words live only in its link.
- A WhatsApp number or email for RSVPs also travels in the link. The card maker tells senders this.
- Names are cleaned before they go into a preview, and pages show them as plain text only.
- Security headers (in `netlify.toml` and `vercel.json`): a content security policy, `Referrer-Policy: no-referrer` (so names in a link aren't passed to other sites), `nosniff`, and `noindex` on card pages so personal cards stay out of search results.

## Credits

Music: "Jingle Bells" by Kevin MacLeod (incompetech.com), licensed under CC BY 4.0. The credit is shown on every card and must stay there.

Fonts: Cormorant Garamond and Jost (SIL Open Font License), included in `public/assets/fonts`.
