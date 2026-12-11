# Packages and manual QR payment: design

Date: 11 December 2026
Status: approved by the owner, 11 December 2026

## Why

Rato Panda Digitals sells animated Christmas cards and invitations. Today everything is free:

- anyone can open the card maker and create a card;
- anyone can type a card address by hand (`/gift?to=Sarah&from=Anna`) and get a full card without the maker;
- every card has a "Make your own card" link back to the free maker, so each card sent gives the product away again.

The owner wants to charge, with a value-for-money position: affordable prices, no cut in quality, no nickel-and-diming. Competitors charge per guest and per extra (Paperless Post, Greenvelope) or much more in Nepal (Nimtto Rs 2,999 to 6,999). This product sends one link to any number of people, so it charges once per card.

Most Nepali online shoppers still prefer cash on delivery because they fear paying before they receive anything. Trust is the main thing the payment step has to earn.

## Goals

- Three packages now, priced per card with unlimited guests:

  | Package | Price | What it includes |
  |---|---|---|
  | Free | Rs 0 | Gift box style (its three current colours), greeting and personal note, a small "Made with Rato Panda" mark |
  | Greeting | Rs 99 | All 5 styles, every colour option, no mark |
  | Invitation | Rs 299 | Greeting, plus event date and time, detail lines, photo, RSVP, calendar |

- A fourth package, **Business** (Rs 1,499, 50 personalised cards with logo), is shown with "Order on WhatsApp". The owner makes these by hand until bulk cards are built after Christmas.
- Customers pay by scanning the company's existing business QR code. The owner confirms each payment and the card unlocks.
- The customer sees their full finished card before paying.
- The "Make your own card" link stays and leads to the maker and its prices.
- Hand-typed card addresses no longer give a full card for free.

## Non-goals

- Automatic payment (Khalti, eSewa, Fonepay gateways). Possible later.
- A new QR per order with the amount built in (needs Fonepay dynamic QR through the bank).
- Customer accounts or logins. The private edit link stays the way a customer returns to their card.
- Bulk Business cards (after Christmas).
- Payments from outside Nepal.

## Anti-goals

- A card unlocking without the owner having checked the payment in the company's own bank or wallet app.
- One payment unlocking two orders.
- Anyone other than the owner being able to approve payments.
- Guests (people receiving cards) seeing prices, payment screens or upgrade prompts.
- Pressure tricks: fake timers, fake scarcity, hidden costs.
- Collecting files or personal data the product does not need.

## Constraints

- Static site plus small serverless functions; no build step. Must work on Vercel, Netlify and the local dev server, the same way `/api/cards` does (logic in `lib/`, hosts only wrap it).
- Card records live in Upstash Redis as `card:<id>` with `{ d, p, h, c, u }`, kept 400 days.
- Security headers (CSP `script-src 'self' 'unsafe-inline'`, etc.) are set in `vercel.json` and `netlify.toml`, which a test keeps in agreement.
- Christmas is 14 days away.

## Approaches considered

1. **Khalti automatic payment.** Instant unlock, but needs merchant approval of unknown length and a negotiated fee. Set aside for now.
2. **New QR per order with the amount built in (Fonepay dynamic QR).** No wrong amounts, but needs bank approval like Khalti.
3. **The company's existing business QR, plus an amount and an order code per order, confirmed by the owner (chosen).** Works today, no fees, every bank and wallet app can pay it. The cost is the owner's time and a short wait for the customer.

The owner chose option 3.

## How it works

### The price follows what is on the card

The server works out which package a card needs from its saved contents, so the price can never be changed from the browser:

- **Invitation** if it has a date, detail lines, a photo, or a reply number or email;
- otherwise **Greeting** if it uses any style other than the gift box, or a colour beyond the gift box's three current ones;
- otherwise **Free**.

Each card record gets `t`, the package paid for, and `pp`, the last version that was paid for (design and details). Guests always see the newest version that is covered by what was paid. If a customer edits a Greeting card and adds a date, the maker asks for the difference (Rs 200); guests keep seeing the last paid version until it is approved.

Cards saved before this change have no `t` and count as fully paid, so nothing already shared breaks.

### What the guest sees

- **Short link, covered by payment:** the full card, as today.
- **Short link, free card:** the full gift box card with a small line at the bottom: "Made with Rato Panda. Make yours free." linking to the maker.
- **Short link, waiting for payment:** "This card is almost ready." No prices. The WhatsApp link preview still works.
- **Hand-typed address:** the card with a "Preview" ribbon. Inside the maker's own live preview the ribbon is hidden, so customers see their card cleanly while making it.

The server tells the card page which case applies alongside the card details it already injects for short links.

### What the customer sees

1. They make their card in the maker as today and see it in the live preview.
2. The send step shows one price line, for example "Greeting card, Rs 99, send to as many people as you like", and a "Pay Rs 99" button. Free cards keep "Create my card link".
3. The payment panel shows:
   - the company QR code;
   - the exact amount, large;
   - the order code, for example `RP-7K2M`, with a copy button and "Write this code in the remarks";
   - a box for the transaction ID from their payment app, and a "I have paid" button;
   - trust details: company name, PAN number, WhatsApp number, and the promise "If your card does not work, we fix it or refund you."
4. After they submit, the maker shows "We are checking your payment. This usually takes under 30 minutes between 8 am and 10 pm." The page checks every 20 seconds and changes to "Paid. Your card is ready to send" with the link, QR and WhatsApp button. Their edit link brings them back to the same screen if they close the page.
5. If the owner rejects the payment, the customer sees the reason (for example "We could not find this payment") and a WhatsApp button to sort it out.

### What the owner sees: the admin page

A private page at `/admin`, not linked anywhere, not indexed.

- Login with the owner's password plus a 6-digit code from an authenticator app.
- A list of orders waiting for a check, newest first: order code, amount, package, transaction ID, time submitted. The page refreshes itself and shows a count in the browser tab so the owner can keep it open.
- Each order has **Approve** and **Reject** (with a short reason). Approve asks the owner to confirm they found the payment, with that amount and code, in the company's own bank or wallet app.
- A history of approved and rejected orders, and the audit log.
- **Lost link help:** the owner can search by order code or transaction ID and press "Make a new edit link". This replaces the card's edit key (the old edit link stops working) and shows the new one once, for the owner to send to the customer on WhatsApp. The guest link does not change. Recorded in the audit log.

### No customer login

Customers do not create accounts. Their private edit link is how they return. Reasons: a login adds a step before a Rs 99 purchase in a market that is already wary of paying online; it means storing passwords or paying for SMS codes; and it adds personal data to protect. To make losing the link unlikely, after payment the maker shows the edit link with "Save this link" buttons (send it to yourself on WhatsApp, copy, or bookmark), and the browser remembers the customer's recent cards. A light phone-number login comes later, only when reminders and saved contacts need it.

### Orders

- `POST /api/orders { id, key }`: checks the card's edit key, works out the amount still owed, and creates an order: a code from unambiguous letters and digits, the card id, the amount, the package, status `pending`, expiring after 24 hours. One open order per card; asking again returns the same one.
- `PUT /api/orders { code, key, txn }`: the customer adds their transaction ID. Status becomes `submitted`.
- `GET /api/orders?code=...&key=...`: the customer's view of their order status.
- Admin actions are separate endpoints under `/api/admin/`.

## Security

**Admin login**
- Password stored only as a salted PBKDF2 hash (Web Crypto, at least 600,000 iterations) in an environment setting. The plain password is never in the code or the repository.
- Second factor: a time-based 6-digit code (TOTP, the standard used by Google Authenticator and similar), with its secret in an environment setting. A code is accepted once only (the last used time step is remembered).
- Login attempts limited per visitor and overall (for example 5 per 15 minutes per visitor, 20 per hour in total), with the same error message for any wrong detail.
- Session: a random token, stored on the server (in Redis, 8-hour expiry) and signed with a server secret, in a cookie that is HttpOnly, Secure, SameSite=Strict and valid 8 hours. Because it is stored on the server, "Log out" really ends it.
- Every admin request that changes something must carry the session, a matching `Origin` header, and a custom header, so other websites cannot trigger approvals.

**Payments**
- The owner always checks the payment in the company's own app. Nothing the customer sends counts as proof, and screenshots are not accepted (no file uploads at all).
- A transaction ID can be used for one approved order only; approval fails if it was used before.
- The amount owed is set by the server and shown to the owner beside the order; approval is for that amount only.
- Orders expire after 24 hours; expired orders cannot be submitted or approved.
- Approval first claims the transaction ID (`txn:<id>` set only if not already set, holding the order code), then marks the order approved and the card paid. If a step fails part way, approving the same order again finishes the job; a different order can never claim the same ID.
- Order codes are random, not counting up, so codes cannot be guessed; the customer's views of an order also need the card's edit key.

**Site**
- The QR image is a file in the site itself (`public/assets/pay/`), served only from the company's domain. Nothing on the site can change it.
- Admin pages and API answers are never cached, never framed, and marked noindex. The existing security headers apply.
- The transaction ID box accepts only letters, digits and dashes, up to 40 characters. All text shown on the admin page is escaped.
- Audit log: every login, failed login, approval and rejection is recorded with time and order code (visitor addresses hashed, as for the existing limits), keeping the last 1,000 entries.
- Personal data: no customer names, phone numbers or emails are stored beyond what the card itself already holds.

**Settings (names only, values set in Vercel)**
- `ADMIN_PASSWORD_HASH`, `ADMIN_TOTP_SECRET`, `SESSION_SECRET`.
- A small script (`npm run admin:setup`) creates the password hash and authenticator secret on the owner's own machine and shows a QR code for the authenticator app. The owner pastes the values into Vercel.
- Without these settings, payments are off and the site works as today.

## Testing

- Unit tests: price rules; "is this card covered"; order creation, expiry, one order per card; submitting a transaction ID; approval rules (wrong session, wrong origin, reused transaction ID, expired order, repeated approval); TOTP checking; password hash checking; login limits.
- Browser runs on the local dev server: free card, Greeting card paid and approved, rejected payment, upgrade to Invitation, guest views in each state, admin login and approval, at phone and desktop widths.
- The existing sweep, plus checks that no admin page or API answer can be cached or framed.

## Calls made (correct any of them)

- The gift box's three current colours stay free; new colours added later are a Greeting perk.
- Free cards can carry a personal note and the sender's name.
- Prices shown are final, including VAT if the company is VAT-registered.
- The promised checking time is "under 30 minutes between 8 am and 10 pm". The owner can change the wording.
- No refunds through the site; the owner refunds directly.
- The owner provides the QR image(s) to place in `public/assets/pay/`, plus the company name, PAN and WhatsApp number to show on the payment panel.

## Left to the builder

Exact wording, layout of the payment panel and admin page, storage field names, and how the maker restores itself from the edit link, within the rules above.

## Later

- Richer 3D and wrapping colours (next piece of work; colours become a Greeting perk).
- Business bulk cards and the New Year card, around 1 January.
- "Opened" alerts and "Send one back".
- Automatic payment (Khalti, then eSewa) if order volume makes manual checking too slow.
