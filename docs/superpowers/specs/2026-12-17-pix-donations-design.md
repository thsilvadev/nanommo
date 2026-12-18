# PIX donations → Soul Tokens — design

Date: 2026-12-17 · Status: approved by user 2026-12-17 (packages revised, admin panel added as stage 2) · Base: `develop` @ 5a97320b

## Intent

Players can chip in to cover the server's cost. A **"Donate and redeem STs"** button on the Soul Shop page lets a player pay by PIX and receive Soul Tokens at **R$ 1 = 1,000 ST**, credited automatically, with no human in the loop. Money lands in the user's personal (CPF) Mercado Pago account.

Success: a player picks a package, pays the QR from their bank app, and within seconds sees the ST balance rise in the open game, without a relog, without the user doing anything, and never credited twice.

## Goals

- A donation entry point on the Soul Shop page, with fixed packages, an in-game PIX QR code + copy-paste code, and an automatic credit.
- Credits are exactly-once even under webhook retries, duplicate notifications, polling races and restarts.
- The feature is **off by default**: with no Mercado Pago credentials configured the button is hidden and the endpoints return 404/503. Deploys never break because of missing keys.
- A step-by-step operator guide for the user (create the account, the application, the credentials, the webhook) shipped with the change.

## Non-goals

- Card (user decision 2026-12-17: PIX only for now — card via Checkout Pro would reuse the settle path but brings chargeback fraud risk on virtual goods), boleto, subscriptions, recurring Pix Automático (needs a CNPJ).
- Invoices / nota fiscal, CNPJ, tax reporting tooling.
- A refund flow in the UI. Refunds/chargebacks (PIX MED) are handled by hand (see Edge cases).
- An admin dashboard **in stage 1**. It is stage 2 (below), planned separately.
- Changing tournament wagers. **User decision:** keep ST wagerable as today and accept the gateway-ToS risk (option 3 of the discussion).

## Anti-goals (a failure even if it "works")

- Crediting ST for a payment the server did not confirm with Mercado Pago itself (trusting the webhook body or the client).
- Crediting twice, or taking money and never crediting without a trace.
- Leaking the access token to the frontend or logs.
- Making the deploy refuse to start when the keys are absent.

## Constraints

- Server authority: the client only asks to create a charge and reads its status; the credit happens only on the server after `GET /v1/payments/{id}` returns `approved`.
- Use `creditSoulTokens()` (`apps/api/src/modules/character/account-wallet.ts`) inside the same transaction as the payment's status claim; bump `characters."stateVersion"` and call `BattleService.publishQueueUpdated(characterId)` afterwards, exactly like `CharacterService.grantSoulTokensForCharacterName` does, so the open game updates at once.
- JWT carries `userId`; ownership in the query predicate (`{ id, userId }`), 404 not 403.
- Migrations forward-only, written but **not run**. Delivery is a merge into local `develop`, never a push (pushing `main` deploys production).
- UI text localized en/pt via `LocaleService`.
- Mercado Pago requires an `X-Idempotency-Key` header on payment creation and a payer e-mail on PIX payments.

## Approaches considered

| Approach | Trade-off | Verdict |
|---|---|---|
| **A. Mercado Pago, QR inside the game** (`POST /v1/payments`, `payment_method_id: "pix"`, webhook + status re-fetch) | ~0.99% fee (R$ 0.05 on R$ 5), CPF accounts allowed; fiddlier API setup | **Picked by the user** |
| B. AbacatePay / Asaas, same flow | Cleaner API but fixed fee per PIX (R$ 0.80 / R$ 1.08–2.15), 16–43% of a R$ 5 donation | Rejected: eats small donations |
| C. Static PIX key + manual `/give-st` | Zero cost and code, but manual, slow, unprovable | Rejected: does not run by itself |

## Design

### Packages (user decision)

Fixed packages; larger ones carry a bonus over the base R$ 1 = 1,000 ST:

| Package | Price | ST | Bonus |
|---|---|---|---|
| `brl_5` | R$ 5,00 | 5,000 | — |
| `brl_10` | R$ 10,00 | 11,000 | +10% |
| `brl_25` | R$ 25,00 | 30,000 | +20% |
| `brl_50` | R$ 50,00 | 61,500 | +23% |
| `brl_100` | R$ 100,00 | 125,000 | +25% |
| `brl_500` | R$ 500,00 | 700,000 | +40% |

Defined once in `@nanommo/shared` (id, `amountCents`, `soulTokens`) so the API and the frontend agree; the server only accepts a package id, never an amount from the client.

### Data — migration `1801600000000-PixPayments`

Table `pix_payments`:

- `id uuid PK` (our id; sent to MP as `external_reference`)
- `user_id uuid NULL REFERENCES users(id) ON DELETE SET NULL` (rows outlive a deleted account, so a paid charge always leaves a trace — builder's call after review)
- `character_id uuid NULL` (whose socket gets the push)
- `package_id varchar(32) NOT NULL`, `amount_cents int NOT NULL`, `soul_tokens int NOT NULL`
- `provider varchar(16) NOT NULL DEFAULT 'mercadopago'`, `provider_payment_id varchar(64) UNIQUE NULL`
- `status varchar(16) NOT NULL` — `pending | approved | credited | expired | cancelled | rejected | refunded | credit_failed`
- `qr_code text`, `qr_code_base64 text`, `ticket_url text`, `expires_at timestamptz NOT NULL`
- `created_at`, `updated_at`, `credited_at timestamptz NULL`, `last_provider_status varchar(32) NULL`
- index on `(user_id, created_at desc)`, partial index on `status = 'pending'`

### API — new `modules/payments`

- `PaymentsModule` with `MercadoPagoClient` (thin `fetch` wrapper over `https://api.mercadopago.com`; no SDK dependency), `PixDonationService`, `PaymentsController`.
- Config read from `ConfigService`: `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET`, `PUBLIC_API_URL` (e.g. `https://api.idlelords.com`). Missing token ⇒ `enabled = false`.

Endpoints (JWT unless noted):

1. `GET /payments/pix/config` → `{ enabled, packages }`. Allowed without appearance? No: same guards as the rest of the Soul Shop.
2. `POST /payments/pix` `{ packageId }` → creates the row (`pending`, `expires_at = now + 30 min`), calls MP `POST /v1/payments` with `transaction_amount`, `description: "Idle Lords — <n> Soul Tokens"`, `payment_method_id: "pix"`, `payer.email` = the account's e-mail, `external_reference = row.id`, `notification_url = PUBLIC_API_URL + /payments/mercadopago/webhook`, `date_of_expiration`, header `X-Idempotency-Key: row.id`. Stores `provider_payment_id` and `point_of_interaction.transaction_data.{qr_code, qr_code_base64, ticket_url}`. Returns the payment view. If the user already has a non-expired `pending` row for the same package, return it instead of creating another. At most 3 pending rows per user (400 otherwise). MP failure ⇒ row `cancelled`, 502 with a friendly message; MP's error detail is logged (never the token) so a payer-e-mail refusal is diagnosable.
3. `GET /payments/pix/:id` → the payment view for the owner (404 otherwise). If still `pending`, it **reconciles**: re-fetches the payment from MP and runs the same settle path as the webhook. Rate-limit the reconcile to once per 5 s per payment (timestamp column or in-memory).
4. `POST /payments/mercadopago/webhook` (public, no JWT, no appearance guard, always answers 200/204 quickly except on bad signature → 401). Accepts MP's `{ type: "payment", data: { id } }` (and `?type=payment&data.id=` query form). Verifies `x-signature` (`ts=…,v1=…`) as HMAC-SHA256 of `id:<data.id>;request-id:<x-request-id>;ts:<ts>;` with `MERCADOPAGO_WEBHOOK_SECRET` when the secret is set. Then, whatever the body says, settles by **re-fetching** `GET /v1/payments/{data.id}`.

Settle path (single function, idempotent):

- Find the row by `external_reference` from the fetched payment (not from the webhook body); ignore if unknown.
- Check the fetched payment: `status === "approved"`, `transaction_amount * 100 === amount_cents`, `currency_id === "BRL"`, id matches `provider_payment_id`. A mismatch ⇒ log loudly, mark `credit_failed`, no credit.
- In one transaction: `UPDATE pix_payments SET status='credited', credited_at=now() WHERE id=$1 AND status IN ('pending','expired') RETURNING …` (the claim; zero rows ⇒ already settled, stop). Then `creditSoulTokens(manager, user_id, soul_tokens)` and bump `stateVersion`. If the credit throws (balance cap), roll back and set `credit_failed` in a separate statement, log for manual handling.
- After commit: `publishQueueUpdated(characterId)` (failure only logged) and a log line `[pix] credited <userId> +<st> payment <id>`.
- Fetched status `cancelled`/`rejected`/`expired` on a pending row ⇒ store it, no credit. `refunded`/`charged_back` on a credited row ⇒ set `refunded` and log a warning; ST are **not** clawed back automatically (manual decision by the user).
- Note: a payment approved after our `expires_at` still credits (the money arrived): hence `status IN ('pending','expired')` in the claim.

Expiry sweep: rows past `expires_at` still `pending` flip to `expired` lazily (on read) — no scheduler needed. As a safety net for lost webhooks, a repeatable job (every 5 min, on a new `payments` Bull queue or a `setInterval` in the service guarded to one instance) reconciles `pending` rows created in the last 24 h. Builder picks the mechanism; it must be idempotent.

### Frontend — Soul Shop

- A highlighted **"Donate and redeem STs"** card/button at the top of the Soul Shop page, hidden when `/payments/pix/config` says `enabled: false`.
- Clicking opens a modal:

```
┌ Donate and redeem STs ─────────────────────────┐
│ Idle Lords is free. Donations help pay for the │
│ server. 1,000 ST per R$ 1, bonus on bigger ones.│
│                                                 │
│  [ R$ 5 · 5,000 ]    [ R$ 10 · 11,000 +10% ]    │
│  [ R$ 25 · 30,000 +20% ] [ R$ 50 · 61,500 +23% ]│
│  [ R$ 100 · 125,000 +25% ] [ R$ 500 · 700,000 +40% ]│
│                                                 │
│  ST are not refundable or exchangeable for      │
│  money.                     [ Generate PIX ]    │
└─────────────────────────────────────────────────┘
        ↓ after Generate PIX
┌ Pay with PIX ──────────────────────────────────┐
│        ▓▓▓▓▓▓▓▓  (QR from qr_code_base64)       │
│ R$ 10,00 → 10,000 ST · expires in 29:41         │
│ [ Copy PIX code ]                               │
│ Waiting for payment…  (spinner)                 │
└─────────────────────────────────────────────────┘
        ↓ on credited
  "Thank you! +10,000 ST added." (the topbar balance already rose via socket)
```

- While the payment step is open, poll `GET /payments/pix/:id` every 4 s (stop on a final status, on close, or at expiry). The socket push updates the balance; polling only drives the modal's state. Closing the modal does not cancel the charge: paying later still credits.
- New strings added to the en/pt locale tables.

### Operator guide

`docs/deployment/pix-donations.md`, step by step for the user: create/upgrade the Mercado Pago account (CPF) and register a PIX key in it; create an application in "Suas integrações" (Checkout Transparente / payments); copy test and production access tokens; configure the webhook URL `https://api.idlelords.com/payments/mercadopago/webhook` for the "Pagamentos" event and copy its secret; add `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET`, `PUBLIC_API_URL` to the server `.env` (not added to the deploy's `require_env`); run the migration; make a R$ 5 test donation from a game account whose e-mail is **different** from the Mercado Pago account's (MP refuses a payer equal to the collector; its test credentials never approve a PIX, so this real donation is the end-to-end test); how to read the `[pix]` log lines; what to do on a refund/MED or `credit_failed` (`/give-st` or a manual SQL).

## Stage 2 — in-game admin panel (user decision, separate plan)

Implemented 2026-12-18 on `feat/admin-panel` (role `gm`, read-only, players online added; see STATUS.md). Ships after stage 1 is tested. Decided by the user: an `/admin` route inside idlelords.com, for the owner's account only, covering **donations and server health**. Security shape (agreed): every `/admin/*` endpoint checks the role in the database on each request (like `GmAccessService`), answers 404 to anyone else, logs each access, and is read-only in its first version; any later mutating action re-asks the password. Content proposed: donation totals (day / month / all-time), a filterable list (status, player, package, date), alerts (`credit_failed`, orphan, refunded), and health (players online, battle-queue depth, recent errors). Open for its own design pass: whether admin is a new `role` value (a superset of `gm`) or `gm` itself, the exact health metrics and where they are read from.

## Edge cases

- Duplicate webhooks / webhook + polling at the same time → the conditional claim credits once.
- Webhook arrives before `provider_payment_id` was stored → the row is found via `external_reference`, so ordering does not matter.
- Webhook lost → polling while the modal is open, plus the sweep job.
- Player deletes the character → ST are on the account; `character_id` only targets the socket push.
- Account deleted (even with a QR still open) → `ON DELETE SET NULL` keeps the row; if it is later paid, the settle path finds `user_id IS NULL`, marks `credit_failed` and logs `[pix] orphan payment` for manual handling (refund in MP). Account deletion is not blocked.
- Forged webhook → signature check + the re-fetch means a fake id never credits.

## Testing

- Node assertion scripts in `apps/api/test/` (repo style): settle path idempotency (double call, concurrent calls), amount/currency mismatch, expired-then-approved credits, refunded marks only, signature verification vectors, disabled-without-token. Mock `MercadoPagoClient`.
- Frontend spec for the modal states (config disabled hides the button; pending → credited).
- Manual: MP test credentials against the local stack (webhook unreachable locally — polling covers it), then one real R$ 5 donation in production after deploy.

## Left to the builder

Exact file layout inside `modules/payments`; the sweep mechanism; the QR rendering (prefer MP's `qr_code_base64` image, no new dependency); styling consistent with the current Soul Shop; whether an OpenSpec change is written alongside (project convention: yes); STATUS/ARCHITECTURE/SPEC/ENGINEERING_NOTES entries.
