# How everything flows

Four views of the same system: the **customer** who makes a card, the **guest** who opens it,
**you** (the owner) who checks payments, and the **app** underneath. The diagrams show on GitHub
(and in VS Code with a Mermaid preview extension); the text under each one says the same in words.

---

## 1. Customer flow (making and sending a card)

```mermaid
flowchart TD
    A["Opens the site"] --> B["Picks a style, colour, words<br/>(live preview pinned at the top on phones)"]
    B --> C{"Price shown next to the preview"}
    C -->|"Free (gift box, classic colours)"| D["Create my card link"]
    D --> E["Link + QR appear → send on WhatsApp"]
    C -->|"Rs 99 (other styles or premium colours)"| F["Pay Rs 99: card is saved, payment box opens<br/>(QR with amount + order code)"]
    F --> G["Pays in eSewa / Khalti / bank app"]
    G --> H["Types the transaction ID → I have paid"]
    H --> I["Link unlocks at once → can send it now"]
    I --> J{"You check the payment"}
    J -->|"Approved"| K["Page says Paid. Guests see the full card"]
    J -->|"Rejected"| L["Page shows your reason →<br/>fixes the ID or messages you"]
    L --> H
```

1. Pick a style, colour and words. The small preview at the top shows every change; **Full size**
   plays the real 3D opening.
2. The running **Total** shows what it costs. Rs 99 covers any style and colour;
   invitation details (date, details, photo, replies) are free on any card.
3. Free card → **Create my card link** → send.
4. Paid card → **Pay** → scan the QR (amount and order code are filled in) → type the **transaction ID**
   → **I have paid**. The link unlocks straight away and can be sent before you approve.
5. Keep the **private edit link** (Send it to myself on WhatsApp). The card also stays under
   "Your recent cards on this device".

**Changing the card later:** open the edit link, change it, **Save changes**. Same link, same QR.
Adding party details to a Rs 99 card asks only the **Rs 200 difference**; until it's paid, guests keep
seeing the last paid version.

---

## 2. Guest flow (opening a card)

```mermaid
flowchart TD
    A["Taps the link or scans the QR"] --> B{"Is the card paid for, or free?"}
    B -->|"Not yet approved"| C["This card is almost ready. Check back soon."]
    B -->|"Yes"| D{"Phone can show 3D,<br/>Less motion off?"}
    D -->|"Yes"| E["3D opening: tap the gift / seal / globe / ornament / doors"]
    D -->|"No, slow, or 3D fails"| F["Regular opening (same card, no 3D)"]
    E --> G["Card rises upright, gold light sweeps across it"]
    F --> G
    G --> H["Reads the words, handwritten signature,<br/>countdown, party details, replies on WhatsApp/email"]
```

- 3D is skipped automatically if the phone has no 3D support, the guest chose Less motion, the 3D
  files take more than 7 seconds, or anything in 3D fails. The guest always gets the card.
- A card address typed by hand (not a real card link) shows a **PREVIEW** ribbon.

---

## 3. Owner flow (you, checking payments)

```mermaid
flowchart TD
    A["Open /admin, log in<br/>(password + 6-digit Authenticator code)"] --> B["To check: amount, order code, transaction ID"]
    B --> C["Open your own Fonepay / bank app"]
    C --> D{"Same amount, code in remarks,<br/>same transaction ID?"}
    D -->|"All match"| E["Approve → card unlocks within ~20 seconds"]
    D -->|"Missing or wrong amount"| F["Reject with a reason → customer sees it"]
    G["Customer messages: I paid but never<br/>sent the ID / phone died"] --> H["Find an order (their order code)"]
    H --> I["Find the payment in your app"]
    I --> J["Type its transaction ID → Approve with this ID"]
```

Rules that never change:
- **Never approve because of a screenshot.** Only money you can see in your own app.
- Each transaction ID can unlock **one** order only (the system refuses a second use).
- Every login, approval and rejection is in **Activity** with the time. An approval where you typed
  the ID says "(transaction ID typed by you)".

---

## 4. Payment working flow (what state a payment is in)

```mermaid
stateDiagram-v2
    [*] --> Open: customer presses Pay
    Open --> Sent: customer types transaction ID
    Open --> Closed: 24 hours pass, or the card changed
    Sent --> Approved: you approve
    Sent --> Rejected: you reject
    Rejected --> Sent: customer sends a corrected ID
    Closed --> Approved: you type the ID from your app
    Open --> Approved: you type the ID from your app
    Approved --> [*]
```

| State | What it means | Customer sees | Guests see |
|---|---|---|---|
| **Open** | QR shown, not paid or ID not sent yet (24 h to pay) | Payment box with QR | Nothing to see yet (link locked) |
| **Sent** | Transaction ID sent, waiting for you | "We are checking your payment" | "Almost ready" |
| **Approved** | You found the money | "Paid. Your card is ready to send." | The full card |
| **Rejected** | You couldn't match it | Your reason, can try again | "Almost ready" |
| **Closed** | 24 hours passed or the card changed (old QR amount is wrong) | A new payment for the right amount | Last paid version, or "almost ready" |

Money safety built in:
- The **amount is set by the server**, never by the customer's phone.
- While a payment is **Sent**, no second payment can start: adding extras asks only for the
  **difference**, after you approve.
- If the card changes while a payment is **Open**, the old QR is closed so nobody pays the wrong amount.
- Closed and unpaid orders stay findable for **30 days**, so a late payment can still be matched.

---

## 5. What if… (common problems)

| Situation | What happens | What to do |
|---|---|---|
| Power cut / page closed **before paying** | Card is saved | Reopen the site → "Your recent cards" or the edit link |
| Paid, page closed **before typing the ID** | Same payment box comes back when the card is reopened | Type the transaction ID |
| Paid, came back **after 24 hours** | Payment window closed | Customer sends order code on WhatsApp → you **Approve with this ID** |
| **Different phone**, no edit link | Card is safe on the server | You: Find the order → **Make a new edit link** |
| Customer typed the **wrong ID** | You can't find it → Reject with a reason | Customer sends the right ID |
| Paid **wrong amount** | Doesn't match | Reject ("The amount is different"); refund or collect the rest yourself |
| Internet down while making | Words stay on the page | Try again when it's back |
| Old phone, no 3D | Regular opening | Nothing: it happens by itself |

---

## 6. App flow (how the parts connect)

```mermaid
flowchart LR
    subgraph Phone["Customer's / guest's browser"]
        M["Card maker<br/>index.html"]
        P["Card pages<br/>gift, envelope, globe, tree, doors"]
        T["3D opening<br/>three.js, loaded only when used"]
        AD["Admin page<br/>/admin"]
    end
    subgraph Host["Vercel (or Netlify)"]
        MW["middleware: short links /c/…<br/>+ link previews"]
        C["/api/cards<br/>save, load, edit"]
        O["/api/orders<br/>start, send ID, status"]
        A["/api/admin<br/>login, approve, reject, find"]
    end
    R[("Upstash Redis<br/>cards, orders, logins, activity")]
    M --> C
    M --> O
    P --> MW
    P -.-> T
    AD --> A
    MW --> R
    C --> R
    O --> R
    A --> R
```

- **Prices** come from one file, `public/assets/js/plans.js`, used by both the maker (labels, total)
  and the server (the amount actually charged), so they can never disagree.
- **Without the admin settings** (`ADMIN_PASSWORD_HASH`, `ADMIN_TOTP_SECRET`, `SESSION_SECRET`),
  payments are off and every card is free.
- **Without Redis**, short links can't be made; the maker says so and keeps the customer's words.
