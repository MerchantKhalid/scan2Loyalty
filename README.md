# Scan2Loyalty

Automated restaurant customer acquisition, retention and marketing platform.

**One QR scan = registration + instant reward + retention + repeat sales + referrals + marketing.**

A customer scans a QR code, registers, and immediately gets a welcome coupon (default: 50% off one appetizer, valid 10 days). From then on the system follows up automatically: feedback requests, unused-coupon reminders, birthday gifts, loyalty points, referral rewards and marketing campaigns.

**Stack:** Next.js 14 (App Router) · TypeScript · Tailwind CSS · Prisma · Neon PostgreSQL · Resend (email) · Twilio (SMS/WhatsApp) · Inngest (background jobs)

---

## Features

| Area | What it does |
|---|---|
| QR registration | Unique QR per restaurant, branch, table or campaign. Mobile registration page with separate email and SMS consent, privacy acceptance and duplicate prevention |
| Welcome coupon | Unique code, 10-day validity, one-time use, configurable minimum spend and eligible categories, shareable coupon card page |
| Coupon engine | Percentage, fixed, free appetizer/dessert, BOGO. Atomic redemption (no double use), validate and redeem API |
| Post-visit | Visits via staff, manual entry or POS API. Feedback message, feedback history, satisfaction analytics, Google review link (never gated or incentivised) |
| 7-day reminder | Sent only if the welcome coupon is still unused. Timing and templates are configurable |
| Birthdays | Message 7 days before and on the day, one unique coupon per customer per year, rescheduled automatically every year (timezone aware) |
| Loyalty | Configurable points per €, reward tiers, bonus points, expiry, append-only ledger, customer loyalty profile page |
| Referrals | Unique referral link per customer. Reward only after the friend's qualifying purchase. Self-referral and duplicate protection |
| Campaigns | Segments (all, inactive 30/60/90 days, high-value, birthday month, loyalty level, new, referrers), preview, test send, schedule or send now, delivery/click/coupon/revenue tracking. Only opted-in customers are targeted |
| Dashboard | KPIs, charts, 7/30/90-day filters, CSV export, CRM with notes and tags, QR management, team roles, settings |
| GDPR | Explicit separate opt-ins, consent history, unsubscribe page, data export (JSON), erasure, retention job, audit log |
| Multi-tenant | Every query is scoped to the logged-in restaurant |

---

## Requirements

- Node.js 20 or 22 (recommended; 18.18+ works, newer versions may behave differently)
- npm
- A free Neon account: https://neon.tech
- Optional: Resend and Twilio accounts for real email/SMS. **Without them, messages are printed in the terminal running `npm run dev`**, so you can test everything locally.

---

## Setup

### 1. Install

```bash
unzip scan2loyalty.zip
cd scan2loyalty
npm install
cp .env.example .env
```

### 2. Configure `.env`

| Variable | Value |
|---|---|
| `DATABASE_URL` | Neon **pooled** connection string (host contains `-pooler`) |
| `DIRECT_URL` | Neon **direct** connection string (no `-pooler`) |
| `AUTH_SECRET` | Run `openssl rand -base64 32` and paste the result |
| `APP_URL` | See "APP_URL and QR codes" below |
| `RESEND_API_KEY`, `EMAIL_FROM` | Optional, for real emails |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`, `TWILIO_CHANNEL` | Optional, for real SMS (`sms`) or WhatsApp (`whatsapp`) |
| `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` | Production only |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | First owner login created by the seed |

**Getting the Neon strings:** Neon console, open your project, click **Connect**. With **Connection pooling ON**, copy the string into `DATABASE_URL`. With it **OFF**, copy the string into `DIRECT_URL`. Keep the quotes and keep `?sslmode=require`.

```
DATABASE_URL="postgresql://USER:PASSWORD@ep-xxxx-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require&pgbouncer=true"
DIRECT_URL="postgresql://USER:PASSWORD@ep-xxxx.eu-central-1.aws.neon.tech/neondb?sslmode=require"
```

### 3. Create the database and demo data

```bash
npx prisma generate
npx prisma migrate dev --name init
npm run db:seed
```

The seed creates a demo restaurant, a QR code (`demo-main`), the four reward tiers and an owner account.

### 4. Run (two terminals)

```bash
# Terminal 1: the app
npm run dev

# Terminal 2: background jobs (reminders, feedback, birthdays, scheduled campaigns)
npm run inngest
```

- App: http://localhost:3000
- Login: http://localhost:3000/login with `admin@demo.pt` / `ChangeMe123!` (or your seed values)
- Customer registration page: http://localhost:3000/r/demo-main
- Inngest dev dashboard: http://localhost:8288

Change the seed password after the first login (add a new owner under **Team** and remove the default one).

---

## APP_URL and QR codes

QR codes encode `APP_URL`. **A QR generated with `http://localhost:3000` cannot be opened by a phone**, because "localhost" on the phone is the phone itself.

**Same Wi-Fi (quick test):**
```bash
ipconfig getifaddr en0        # e.g. 192.168.1.45
```
Set `APP_URL="http://192.168.1.45:3000"` in `.env`, restart `npm run dev`, then reload the **QR codes** page and scan the new code. Download the PNG again, since old files keep the old address.

**Any network (tunnel):**
```bash
brew install cloudflared
cloudflared tunnel --url http://localhost:3000
```
Set `APP_URL` to the printed `https://...trycloudflare.com` address and restart. The address changes every time the tunnel restarts.

**Production:** set `APP_URL` to your real domain **before** generating and printing QR codes.

---

## How to test it end to end

1. **Register** at `/r/demo-main` (tick both consents). You land on the coupon card. The welcome message appears in the terminal.
2. **Duplicate check:** register again with the same email or phone. You get the "already registered" page and no second customer is created.
3. **Front desk:** open **Front desk**, enter the coupon code and an amount (e.g. 30), then **Redeem & record visit**. The visit is saved and 30 points are added. Redeeming the same code again is rejected.
4. **Feedback:** after `feedbackDelayHours` the customer receives a feedback link (set it to 0 under **Automations > Timing** to test within 5 minutes). Submit a rating and see it under **Feedback**.
5. **Reminder:** register another customer and don't redeem. After `reminderDelayDays` the reminder is sent only because the coupon is unused (set to 0 to test).
6. **Referral:** open a customer's profile (`/me/...`), copy the referral link, register a friend through it. **Referrals** shows PENDING. Record a visit at or above the minimum spend and both customers get rewards.
7. **Campaign:** **Campaigns > New**, preview, send a test to an opted-in customer, then schedule or send. Customers without opt-in are never targeted.
8. **Birthday:** register with a birthday a few days ahead and check the `BIRTHDAY_*` jobs under **Automations**.
9. **GDPR:** on a customer page use **Export data** and **Erase customer**. Open the unsubscribe link from any message.
10. **Unit tests:** `npm test`

---

## Dashboard roles

| Role | Access |
|---|---|
| OWNER / ADMIN | Everything, including settings, team, integrations, erasure |
| MANAGER | Campaigns, coupons, QR codes, loyalty rewards, exports |
| STAFF | Front desk (validate, redeem, record visits) and customer lookup |

---

## POS / API integration

Get the key from **Integrations** and send it in an `x-api-key` header.

```bash
# Validate a coupon
curl -X POST $APP_URL/api/coupons/validate \
  -H "x-api-key: YOUR_KEY" -H "content-type: application/json" \
  -d '{"code":"WLC-ABCD2345","amount":42.5}'

# Redeem a coupon (records the visit and awards points)
curl -X POST $APP_URL/api/coupons/redeem \
  -H "x-api-key: YOUR_KEY" -H "content-type: application/json" \
  -d '{"code":"WLC-ABCD2345","amount":42.5,"externalRef":"pos-ticket-1042"}'

# Record a visit (safe to retry: idempotent on externalRef)
curl -X POST $APP_URL/api/visits \
  -H "x-api-key: YOUR_KEY" -H "content-type: application/json" \
  -d '{"email":"maria@example.com","amount":42.5,"externalRef":"pos-ticket-1042"}'
```

---

## Deploy (Vercel + Neon + Inngest Cloud)

1. Push the project to GitHub and import it in Vercel.
2. Add every variable from `.env` in Vercel. Set `APP_URL` to your production URL.
3. Apply the schema to Neon from your machine with the production strings in `.env`:
   ```bash
   npx prisma migrate deploy
   npm run db:seed
   ```
   Commit the `prisma/migrations/` folder first.
4. In Inngest Cloud, create an app and sync `https://YOUR_DOMAIN/api/inngest`. Copy the event key and signing key into Vercel.
5. Resend: verify your sending domain and set `EMAIL_FROM`.
6. Twilio: set up a sender. WhatsApp needs an approved sender and approved templates for business-initiated messages.
7. Replace the default privacy policy under **Settings** with one reviewed by a lawyer.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `P1000 Authentication failed ... ep-xxx...` | `.env` still has the placeholder values. Paste your real Neon strings |
| `@prisma/client did not initialize yet` | Run `npx prisma generate` |
| Schema validation errors | Make sure you use the latest `prisma/schema.prisma` (enums must be multi-line) |
| QR scan does nothing on the phone | `APP_URL` is `localhost`. See "APP_URL and QR codes" |
| No messages arrive | Without Resend/Twilio keys, messages are printed in the `npm run dev` terminal |
| Reminders, feedback or birthdays never run | Start `npm run inngest` (locally), or sync Inngest Cloud (production) |
| Login fails | Check `AUTH_SECRET` is set, and use the `SEED_ADMIN_*` credentials |
| Odd build errors | Use Node 20 or 22 |

---

## Project structure

```
prisma/               schema.prisma, seed.ts
src/lib/              business logic: coupons, loyalty, visits, customers,
                      campaigns, automation, messaging, stats, auth
src/app/r/[code]      QR registration page
src/app/c/[code]      digital coupon card
src/app/me/[token]    customer loyalty profile
src/app/f/[token]     feedback page
src/app/unsubscribe   consent management
src/app/dashboard     admin dashboard and server actions
src/app/api           coupons, visits, tracking, exports, Inngest
```

## How it works

- **Coupon safety:** codes are crypto-random, endpoints are rate limited, and redemption is a single conditional update inside a Serializable transaction, so two simultaneous requests cannot both succeed.
- **Loyalty ledger:** every change is an append-only `LoyaltyTransaction` with `balanceAfter` and a unique idempotency key. The balance is a cached total.
- **Automations:** jobs are stored with a UTC run time and claimed atomically every 5 minutes. They retry with exponential back-off (5 attempts), log each attempt and are idempotent.
- **Consent:** current state is stored on the customer, full history in `CustomerConsent`. Consent is re-checked at send time for every message.
- **Coupon `type` vs `source`:** type is the mechanic (percent, fixed, free appetizer/dessert, BOGO). Source is why it was issued (welcome, birthday, referral, loyalty, campaign, manual).

---

## Known limitations

- "Delivered" means accepted by the email/SMS provider. Delivery and bounce webhooks from Resend and Twilio are not implemented.
- The rate limiter is in-memory (per server instance). Use Redis/Upstash if you run several instances.
- Loyalty points expiry is approximate (not strict first-in-first-out).
- No password-reset flow and no restaurant switcher yet. A user belongs to the first restaurant they were added to.
- No native POS connectors. POS systems integrate through the REST endpoints above.
- Analytics lives on the Overview page (filters, charts, CSV). There is no separate analytics page.
- Review the default privacy policy and consent wording with a lawyer before collecting real customer data.