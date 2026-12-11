# Go-live checklist: packages, Fonepay payments, 3D cards

Checked on 11 December 2026. ✅ done and tested · ⬜ for you to do.

## Built and tested (on this computer)
- ✅ Prices: Free Rs 0 · Greeting card Rs 99 · Invitation Rs 299 · one price, unlimited guests
- ✅ Upgrade pays only the difference (Rs 99 → Rs 299 costs Rs 200); guests keep the last paid version meanwhile
- ✅ Per-order Fonepay QR with amount and order code inside (same format as the Rs 1 test you paid)
- ✅ Company line on the payment panel: Rato Panda Digitals Pvt Ltd, Reg. No 393654, PAN 623629699
- ✅ WhatsApp buttons (+977 9714545363): "Questions?", "Send us your order code", Business package
- ✅ Customer can send the link while the payment is checked; guests see "almost ready" until approved
- ✅ Admin page `/admin`: password + authenticator code, approve / reject, find, new edit link, activity log
- ✅ Security: one-time login codes, login limits, each transaction ID used once, server decides every price,
     edit keys never in links you send, admin page cannot be framed or indexed
- ✅ Five card styles with phone tilt, depth, light and paper edge; iPhone "Tilt" button; Less motion respected
- ✅ New colours on every style: Champagne gold, Silver frost, Rose gold (Rs 99)
- ✅ Music loads only when pressed (1.1 MB instead of 2.2 MB on every open)
- ✅ 62 automatic tests pass; every page clean at 320, 375 and 1280 px; full pay → approve → unlock path works

## For you to do, in this order
1. ⬜ **Commit and push** all changes from VS Code (52+ files, including new folders `docs/`, `lib/`,
   `public/assets/pay/`, `tests/`). Vercel deploys by itself.
2. ⬜ **Make your admin login**, in the project folder: `npm run admin:setup`
   - choose a password of 12+ characters you use nowhere else
   - scan the QR it shows with Google Authenticator (keep the phone safe; it is your second key)
3. ⬜ **Add the three settings in Vercel** → Project → Settings → Environment Variables (Production):
   `ADMIN_PASSWORD_HASH`, `ADMIN_TOTP_SECRET`, `SESSION_SECRET`. Paste each value exactly as printed,
   without quotes. Then **Redeploy**. Never put them in GitHub, chat or email.
4. ⬜ **Check the live site** (https://christmas-3d-pi.vercel.app):
   - `/admin` opens and you can log in
   - make a Rs 99 card, pay it with your own phone, approve it on `/admin`, and open the card link
5. ⬜ **Tell me if the order code shows in your Fonepay statement** (it makes approving easier).
6. ⬜ **Try a card on a real phone**: tilt it (Android), tap Tilt (iPhone), and say if anything stutters.

## Every day while selling
- Keep `/admin` open from 8 am to 10 pm; the page promises checks within about 30 minutes.
- Approve only after you see the money and the transaction ID in your bank or Fonepay app.
  Never approve because of a screenshot.

## Later (not started)
- Business package bulk cards (after Christmas), "card opened" alerts, eSewa direct, cards for other festivals.
- Use your own domain (ratopandadigitals.com.np) for the card site, if you want.
