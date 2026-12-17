# PIX Donations → Soul Tokens (stage 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Donate and redeem STs" button on the Soul Shop lets a player pay a fixed package by PIX (Mercado Pago, QR in the game) and get Soul Tokens credited automatically, exactly once.

**Architecture:** New `apps/api/src/modules/payments` module: a thin `fetch` client for Mercado Pago, one idempotent `settlePixPayment()` that every path (webhook, polling, sweep) funnels through after re-fetching the payment from MP, and a `pix_payments` table. The frontend adds a dialog to the Soul Shop that creates the charge, shows MP's QR image and copy-paste code, and polls status; the balance itself updates through the existing socket snapshot (`publishQueueUpdated`).

**Tech Stack:** NestJS 10, TypeORM raw queries on PostgreSQL 16, Node `fetch`/`crypto`, Angular 18 standalone + Signals, Karma/Jasmine.

**Spec:** `docs/superpowers/specs/2026-12-17-pix-donations-design.md` (stage 1 only; stage 2 admin panel gets its own plan).

## Global Constraints

- Packages, exactly: `brl_5` R$ 5 → 5,000 ST · `brl_10` R$ 10 → 11,000 · `brl_25` R$ 25 → 30,000 · `brl_50` R$ 50 → 61,500 · `brl_100` R$ 100 → 125,000 · `brl_500` R$ 500 → 700,000. The client only ever sends a package id.
- Credit only after `GET /v1/payments/{id}` from Mercado Pago returns `status: "approved"`, `currency_id: "BRL"`, and an amount equal to the row's `amount_cents`. Never from the webhook body or the client.
- Every credit goes through `creditSoulTokens()` (`apps/api/src/modules/character/account-wallet.ts`) inside the same transaction as the conditional status claim; then bump `characters."stateVersion"` and call `BattleService.publishQueueUpdated(characterId)` (failure only logged).
- Feature off when `MERCADOPAGO_ACCESS_TOKEN` is unset: button hidden, `POST`/`GET /payments/pix/:id` answer 404, webhook answers 204 and does nothing. Do **not** add the keys to the deploy workflow's `require_env`.
- Env keys: `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET`, `PUBLIC_API_URL` (e.g. `https://api.idlelords.com`). The token never reaches logs, responses or the frontend.
- PIX charge expires 30 min after creation; max 3 non-expired `pending` charges per user; an existing non-expired `pending` charge for the same package is returned instead of creating a new one.
- Payer e-mail = the account's `users.email`. Modal copy includes "ST are not refundable or exchangeable for money."
- Ownership in the predicate (`id` + `user_id`), 404 not 403. Throw Nest HTTP exceptions.
- Refunds/chargebacks only mark the row `refunded` + warn log; ST are never clawed back automatically. Account deletion keeps rows (`ON DELETE SET NULL`); a paid orphan becomes `credit_failed` with `[pix] orphan payment` logged.
- Migration `1801600000000-PixPayments` is written, **never run** by the implementer. Delivery is a merge into local `develop`; never push.
- All UI strings localized (en key → pt value in `apps/frontend/src/app/core/locale.service.ts`).
- Statuses: `pending | credited | expired | cancelled | rejected | refunded | credit_failed` (the spec's transient `approved` is not stored: the claim goes `pending/expired → credited` in one statement).

## Review Focus

- MP sends the same notification several times, and the player's poll lands at the same instant → exactly one credit (test in Task 4).
- A payment approved after our 30 min `expires_at` (row already `expired`) → still credits; money arrived (Task 4).
- MP rate of notifications from a single IP trips the global per-IP throttler (20 req/10 s) → webhook route must be `@SkipThrottle()` (Task 5 contract test).
- MP API down or returns 4xx when creating a charge (e.g. payer e-mail equal to collector) → row `cancelled`, player sees a friendly error, MP's error body logged without the token (Task 3 + Task 5).
- Player closes the dialog and pays later from the bank app → credited by the webhook or the sweep, balance updates via socket (Task 6 sweep test).

---

### Checkpoint U1 (user, can start now, in parallel): Mercado Pago account

Hand these steps to the user; they unblock Checkpoint U2.

1. Open/log into a **Mercado Pago account with your CPF** (mercadopago.com.br) and register a **PIX key** in it (Seu perfil → Chaves Pix). Use an e-mail on this account different from your Idle Lords game account's, or plan to test with another game account.
2. Go to **Suas integrações** (mercadopago.com.br/developers/panel/app) → **Criar aplicação**. Name "Idle Lords", solution type **Pagamentos online**, integration **Checkout Transparente** (API), no platform/e-commerce.
3. In the application, **Credenciais de teste** → copy the **Access Token** (`TEST-…`). Later, **Credenciais de produção** → activate them (MP asks for site URL `https://idlelords.com` and industry) → copy the production **Access Token** (`APP_USR-…`). Never paste tokens in chat or commits; they go only in `.env` files.
4. **Webhooks** → **Configurar notificações**: production URL `https://api.idlelords.com/payments/mercadopago/webhook`, event **Pagamentos**. Save, then copy the **assinatura secreta** (webhook secret).

---

### Task 1: Shared package catalogue and view types

**Files:**
- Create: `packages/shared/src/pix-donations.ts`
- Modify: `packages/shared/src/index.ts` (add `export * from './pix-donations';`)
- Test: `apps/api/test/pix-packages.test.js`

**Interfaces:**
- Produces:
  - `type PixPackageId = 'brl_5' | 'brl_10' | 'brl_25' | 'brl_50' | 'brl_100' | 'brl_500'`
  - `interface PixPackage { id: PixPackageId; amountCents: number; soulTokens: number; bonusPercent: number }`
  - `const PIX_PACKAGES: readonly PixPackage[]` (in the order above)
  - `function findPixPackage(id: unknown): PixPackage | null`
  - `type PixPaymentStatus = 'pending' | 'credited' | 'expired' | 'cancelled' | 'rejected' | 'refunded' | 'credit_failed'`
  - `interface PixPaymentView { id: string; packageId: PixPackageId; amountCents: number; soulTokens: number; status: PixPaymentStatus; qrCode: string | null; qrCodeBase64: string | null; ticketUrl: string | null; expiresAt: string; creditedAt: string | null }`
  - `interface PixConfigView { enabled: boolean; packages: readonly PixPackage[] }`

- [ ] **Step 1: Write the failing test** `apps/api/test/pix-packages.test.js` (direct-execution Node script, `require('../../../packages/shared/dist')`):

```js
const assert = require('node:assert/strict');
const { PIX_PACKAGES, findPixPackage } = require('../../../packages/shared/dist');
assert.deepEqual(PIX_PACKAGES.map(p => [p.id, p.amountCents, p.soulTokens, p.bonusPercent]), [
  ['brl_5', 500, 5000, 0], ['brl_10', 1000, 11000, 10], ['brl_25', 2500, 30000, 20],
  ['brl_50', 5000, 61500, 23], ['brl_100', 10000, 125000, 25], ['brl_500', 50000, 700000, 40],
]);
assert.equal(findPixPackage('brl_25').soulTokens, 30000);
for (const bad of ['brl_1', '', null, undefined, 5, { id: 'brl_5' }, '__proto__']) assert.equal(findPixPackage(bad), null);
assert.ok(Object.isFrozen(PIX_PACKAGES));
console.log('pix-packages: passed');
```

- [ ] **Step 2: Run it, expect failure** — `node apps/api/test/pix-packages.test.js` → TypeError / assertion (not exported yet).
- [ ] **Step 3: Implement** `packages/shared/src/pix-donations.ts`; freeze the array and each entry; `bonusPercent` is a literal (not derived) so the UI shows exactly these numbers.
- [ ] **Step 4: Build and pass** — `pnpm --filter @nanommo/shared build && node apps/api/test/pix-packages.test.js` → `pix-packages: passed`.
- [ ] **Step 5: Commit** — `git add packages/shared/src/pix-donations.ts packages/shared/src/index.ts apps/api/test/pix-packages.test.js && git commit -m "feat(shared): PIX donation packages"`

---

### Task 2: Migration and entity

**Files:**
- Create: `apps/api/src/database/migrations/1801600000000-PixPayments.ts`
- Create: `apps/api/src/database/entities/pix-payment.entity.ts` (+ export from `apps/api/src/database/entities/index.ts`)
- Create: `apps/api/test/pix-db.js` (shared helper for DB tests, not a test itself)
- Test: `apps/api/test/pix-payments-migration.test.js`

**Interfaces:**
- Produces: class `PixPayments1801600000000` (`name = 'PixPayments1801600000000'`, `down()` throws "forward-only"); entity `PixPayment` mapped to `pix_payments` (read-only use; services use raw SQL).
- Produces: `apps/api/test/pix-db.js` exporting `async function withPixSchema(fn: (db: Shim) => Promise<void>)`, where `Shim = { query(sql, args): Promise<rows[]>, transaction(fn: (m: Shim) => Promise<T>): Promise<T>, client: pg.Client }`. It connects to `process.env.TEST_DATABASE_URL ?? 'postgres://nanommo:nanommo_dev_password@127.0.0.1:5434/nanommo'` (the `pnpm dev:local` Postgres), creates schema `pix_test_<pid>_<n>`, sets `search_path`, creates minimal `users (id uuid PK, email varchar NOT NULL, soul_tokens int NOT NULL DEFAULT 0)` and `characters (id uuid PK, "userId" uuid UNIQUE, "stateVersion" int NOT NULL DEFAULT 0)`, runs `new PixPayments1801600000000().up(shim)` from `dist`, calls `fn`, and drops the schema in `finally`. `transaction` = `BEGIN` / `COMMIT` / `ROLLBACK` on the same client (nested calls just run `fn(shim)`).

Columns (exact): `id uuid PK`, `user_id uuid NULL REFERENCES users(id) ON DELETE SET NULL`, `character_id uuid NULL`, `package_id varchar(32) NOT NULL`, `amount_cents int NOT NULL CHECK (amount_cents > 0)`, `soul_tokens int NOT NULL CHECK (soul_tokens > 0)`, `provider varchar(16) NOT NULL DEFAULT 'mercadopago'`, `provider_payment_id varchar(64) UNIQUE NULL`, `status varchar(16) NOT NULL` with `CHECK (status IN (<the 7 statuses>))`, `qr_code text NULL`, `qr_code_base64 text NULL`, `ticket_url text NULL`, `expires_at timestamptz NOT NULL`, `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()`, `credited_at timestamptz NULL`, `last_provider_status varchar(32) NULL`, `last_reconciled_at timestamptz NULL`. Indexes: `("user_id", "created_at" DESC)`, partial `("created_at") WHERE status = 'pending'`.

- [ ] **Step 1: Write the failing test** `pix-payments-migration.test.js` using `withPixSchema`:
  - insert a user and a `pending` row → OK; `status = 'approved'` → rejects (CHECK); `amount_cents = 0` → rejects; two rows with the same `provider_payment_id` → second rejects;
  - `DELETE FROM users` → the row survives with `user_id IS NULL`;
  - `await assert.rejects(new PixPayments1801600000000().down())`.
- [ ] **Step 2: Run, expect failure** — `pnpm --filter @nanommo/api build && node apps/api/test/pix-payments-migration.test.js` → MODULE_NOT_FOUND for the migration.
- [ ] **Step 3: Implement** the migration (one `CREATE TABLE` + two `CREATE INDEX`), the entity, and `pix-db.js`.
- [ ] **Step 4: Pass** — `pnpm dev:local` Postgres must be up (`docker compose -f docker-compose.dev.yml up -d db`); rerun → `pix-payments-migration: passed`. Do **not** run `db:migrate`.
- [ ] **Step 5: Commit** — `git commit -m "feat(api): pix_payments table (migration not run)"` with the four files.

---

### Task 3: Mercado Pago client and webhook signature

**Files:**
- Create: `apps/api/src/modules/payments/mercadopago.client.ts`
- Create: `apps/api/src/modules/payments/mercadopago-signature.ts`
- Test: `apps/api/test/mercadopago-client.test.js`

**Interfaces:**
- Produces:
  - `interface MpPayment { id: number | string; status: string; transaction_amount: number; currency_id: string; external_reference: string | null; point_of_interaction?: { transaction_data?: { qr_code?: string; qr_code_base64?: string; ticket_url?: string } } }`
  - `interface CreatePixInput { idempotencyKey: string; amountCents: number; description: string; payerEmail: string; externalReference: string; notificationUrl: string | null; expiresAt: Date }`
  - `class MercadoPagoError extends Error { constructor(readonly httpStatus: number, readonly detail: string) }` — `detail` is MP's response body (truncated to 500 chars), never the token.
  - `class MercadoPagoClient { constructor(accessToken: string, fetchImpl: typeof fetch = fetch, baseUrl = 'https://api.mercadopago.com'); createPixPayment(input: CreatePixInput): Promise<MpPayment>; getPayment(id: string): Promise<MpPayment> }`
  - `function verifyMercadoPagoSignature(args: { signatureHeader: string | undefined; requestId: string | undefined; dataId: string; secret: string }): boolean`

`createPixPayment` → `POST /v1/payments`, headers `Authorization: Bearer <token>`, `X-Idempotency-Key`, `Content-Type: application/json`; body `{ transaction_amount: amountCents / 100, description, payment_method_id: 'pix', payer: { email }, external_reference, notification_url (omit when null), date_of_expiration: expiresAt.toISOString() }`. Timeout 10 s via `AbortSignal.timeout`. Non-2xx → `MercadoPagoError`.

Signature manifest (MP docs): parse `x-signature` `ts=<ts>,v1=<hex>`; manifest `id:<dataId lowercased>;request-id:<x-request-id>;ts:<ts>;`; `v1 === HMAC_SHA256(secret, manifest)` hex, compared with `crypto.timingSafeEqual`; any missing part → `false`.

- [ ] **Step 1: Write the failing test** with a fake `fetchImpl` recording calls:
  - `createPixPayment({amountCents: 2500, …})` sends `transaction_amount: 25`, `payment_method_id: 'pix'`, header `X-Idempotency-Key` = input key, `Authorization: 'Bearer TEST-tok'`; returns parsed body.
  - fake 400 `{"message":"payer email forbidden"}` → rejects with `MercadoPagoError`, `httpStatus 400`, `detail` contains `payer email forbidden`, `String(err)` and `err.detail` do not contain `TEST-tok`.
  - `getPayment('123')` → `GET https://api.mercadopago.com/v1/payments/123`.
  - signature: compute the expected `v1` in the test with `crypto.createHmac('sha256','s3cret').update('id:abc123;request-id:req-1;ts:1700000000;').digest('hex')`; `verify({ signatureHeader: 'ts=1700000000,v1=<that>', requestId: 'req-1', dataId: 'ABC123', secret: 's3cret' })` → `true`; wrong secret, missing header, missing request id, tampered ts → `false`.
- [ ] **Step 2: Run, expect failure** — `pnpm --filter @nanommo/api build && node apps/api/test/mercadopago-client.test.js` → MODULE_NOT_FOUND.
- [ ] **Step 3: Implement** both files.
- [ ] **Step 4: Pass** — same command → `mercadopago-client: passed`.
- [ ] **Step 5: Commit** — `git commit -m "feat(api): Mercado Pago client and webhook signature check"`.

---

### Task 4: The settle path (exactly-once credit)

**Files:**
- Create: `apps/api/src/modules/payments/pix-settlement.ts`
- Test: `apps/api/test/pix-settlement.test.js`

**Interfaces:**
- Consumes: `creditSoulTokens` (account-wallet), `MpPayment` (Task 3), `PixPaymentStatus` (Task 1).
- Produces:
  - `type SettleOutcome = { kind: 'credited'; paymentId: string; userId: string; characterId: string | null; soulTokens: number; balance: number } | { kind: 'unchanged' | 'unknown' | 'updated'; paymentId: string | null; status?: PixPaymentStatus; reason: string }`
  - `async function settlePixPayment(db: { query: EntityManager['query']; transaction: <T>(fn: (m: EntityManager) => Promise<T>) => Promise<T> }, payment: MpPayment, logger?: { log(msg: string): void; warn(msg: string): void; error(msg: string): void }): Promise<SettleOutcome>`

Rules (in order):
1. `external_reference` not a UUID or no row with that id → `unknown`.
2. Row has `provider_payment_id` ≠ `String(payment.id)` → `unchanged`, error log (never credit a different payment).
3. `status === 'approved'`:
   - row `status` not in `pending|expired` → `unchanged`.
   - `currency_id !== 'BRL'` or `Math.round(transaction_amount * 100) !== amount_cents` → set `credit_failed` (guarded `WHERE status IN ('pending','expired')`), error log `[pix] amount mismatch` → `updated`.
   - `user_id IS NULL` → set `credit_failed`, error log `[pix] orphan payment <id>` → `updated`.
   - transaction: `UPDATE pix_payments SET status='credited', credited_at=now(), updated_at=now(), provider_payment_id=COALESCE(provider_payment_id,$2), last_provider_status='approved' WHERE id=$1 AND status IN ('pending','expired') RETURNING user_id, character_id, soul_tokens`; zero rows → `unchanged`; else `creditSoulTokens(m, user_id, soul_tokens)` and `UPDATE characters SET "stateVersion"="stateVersion"+1 WHERE "userId"=$1`. If `creditSoulTokens` throws, the transaction rolls back; then a separate guarded update sets `credit_failed` + error log → `updated`. Success log: `[pix] credited <userId> +<st> payment <id>` → `credited`.
4. `cancelled | rejected | expired` (MP statuses) on a `pending|expired` row → set `cancelled`/`rejected`/`expired` respectively → `updated`.
5. `refunded | charged_back` on a `credited` row → `refunded`, warn log `[pix] refunded after credit <id> user <userId> st <n>` → `updated`.
6. Anything else → only `last_provider_status`, `updated_at` → `unchanged`.

- [ ] **Step 1: Write the failing test** `pix-settlement.test.js` with `withPixSchema` (one schema per case or reset rows between cases):
  - `credits once`: pending row (`brl_10`, 1000 cents, 11000 ST), user balance 0 → `settle(approved, 10.0, BRL)` → `kind 'credited'`, balance 11000, row `credited`, `stateVersion` 1; second call → `unchanged`, balance still 11000.
  - `concurrent settles credit once`: second `pg.Client` with its own shim on the same schema; `Promise.all([settle(shimA,p), settle(shimB,p)])` → exactly one `credited`, balance 11000.
  - `expired then approved still credits`: row `expired` → `credited`.
  - `amount mismatch`: `transaction_amount 1.0` on a 1000-cent row → `credit_failed`, balance 0; `currency_id 'USD'` → `credit_failed`.
  - `orphan`: row with `user_id NULL` → `credit_failed`, no throw.
  - `balance cap`: user balance `2147483647 - 100` → `credit_failed`, balance unchanged.
  - `rejected/cancelled`: pending → `rejected`; pending + MP `cancelled` → `cancelled`.
  - `refund after credit`: credited row + MP `refunded` → `refunded`, balance unchanged (no clawback).
  - `unknown reference`: `external_reference: 'nope'` → `unknown`; random UUID → `unknown`.
  - `foreign provider id`: row with `provider_payment_id '111'`, payment id `222` approved → `unchanged`, balance 0.
- [ ] **Step 2: Run, expect failure** — build, `node apps/api/test/pix-settlement.test.js` → MODULE_NOT_FOUND.
- [ ] **Step 3: Implement** `settlePixPayment`.
- [ ] **Step 4: Pass** → `pix-settlement: passed`.
- [ ] **Step 5: Commit** — `git commit -m "feat(api): idempotent PIX settle path"`.

---

### Task 5: Donation service, controller, module wiring

**Files:**
- Create: `apps/api/src/modules/payments/pix-donation.service.ts`
- Create: `apps/api/src/modules/payments/payments.controller.ts`
- Create: `apps/api/src/modules/payments/payments.module.ts`
- Modify: `apps/api/src/app.module.ts` (import `PaymentsModule`)
- Test: `apps/api/test/pix-donation-service.test.js`, `apps/api/test/payments-controller-contract.test.js`

**Interfaces:**
- Consumes: Tasks 1–4; `BattleService.publishQueueUpdated(characterId: string): Promise<void>`.
- Produces:
  - token `export const MERCADOPAGO_CLIENT = Symbol('MERCADOPAGO_CLIENT')` provided by a factory: `new MercadoPagoClient(token)` when `MERCADOPAGO_ACCESS_TOKEN` is set, else `null`.
  - `class PixDonationService { constructor(dataSource: DataSource, config: ConfigService, client: MercadoPagoClient | null, battle: Pick<BattleService, 'publishQueueUpdated'>); isEnabled(): boolean; config(): PixConfigView; create(userId: string, packageId: unknown): Promise<PixPaymentView>; get(userId: string, paymentId: string): Promise<PixPaymentView>; handleWebhook(dataId: string): Promise<void>; reconcilePending(): Promise<number> }` (constructor params decorated `@InjectDataSource()`, `@Inject(MERCADOPAGO_CLIENT)`, `@Inject(forwardRef(() => BattleService))`).
  - Routes on `@Controller('payments')`:
    - `GET pix/config` (JWT) → `config()`.
    - `POST pix` (JWT) body `{ packageId }` → `create`.
    - `GET pix/:id` (JWT) → `get`.
    - `POST mercadopago/webhook` (no guard, `@SkipThrottle()`, `@HttpCode(204)`): reads `data.id` from body or query `data.id`, `type` from body or query (`'payment'` only, else ignore); when `MERCADOPAGO_WEBHOOK_SECRET` is set and `verifyMercadoPagoSignature` fails → `401`; else `handleWebhook(dataId)`. Errors inside `handleWebhook` are logged and still answer 204 for unknown ids, but a MP fetch failure answers 500 so MP retries.

Behaviour:
- `create`: disabled → 404; `findPixPackage` null → 400 `Unknown package`; existing non-expired `pending` row of the user with that package → return it; count of non-expired `pending` rows ≥ 3 → 400 `Too many open PIX charges`; insert row (`gen_random_uuid()` or `crypto.randomUUID()`, `expires_at = now + 30 min`, `character_id` from `characters WHERE "userId"`), call `client.createPixPayment({ idempotencyKey: row.id, amountCents, description: \`Idle Lords — ${soulTokens.toLocaleString('en-US')} Soul Tokens\`, payerEmail: users.email, externalReference: row.id, notificationUrl: PUBLIC_API_URL ? \`${PUBLIC_API_URL}/payments/mercadopago/webhook\` : null, expiresAt })`, store `provider_payment_id` + QR fields; on `MercadoPagoError` or network error → row `cancelled`, log `[pix] create failed <httpStatus> <detail>`, throw `BadGatewayException('Could not create the PIX charge. Please try again in a moment.')`.
- `get`: row by `{ id, user_id }` else 404 (also 404 for a non-UUID id). If `pending` and `last_reconciled_at` older than 5 s (or null) and enabled: set `last_reconciled_at = now()`, `client.getPayment(provider_payment_id)`, `settle`, push on `credited`. Then if still `pending` and `expires_at < now()` → guarded update to `expired`. Return the fresh view.
- `handleWebhook(dataId)`: `client.getPayment(dataId)` → `settle` → push on `credited`.
- Push helper: on `credited` with a `characterId`, `await battle.publishQueueUpdated(characterId)` inside try/catch (warn log).

- [ ] **Step 1: Write the failing service test** `pix-donation-service.test.js` (`withPixSchema`, fake client object, fake battle recording pushes, `config = { get: k => env[k] }`):
  - disabled (`client null`): `config()` → `{ enabled: false, packages: PIX_PACKAGES }`; `create` → rejects `NotFoundException`.
  - `create(user, 'brl_25')` → view `amountCents 2500, soulTokens 30000, status 'pending'`, QR fields from fake; fake saw `idempotencyKey === view.id`, `externalReference === view.id`, `payerEmail` = user's e-mail, `notificationUrl 'https://api.example/payments/mercadopago/webhook'`, `expiresAt` ≈ now + 30 min (±5 s).
  - same package again → same id, fake called once. Three different packages → fourth rejects `BadRequestException`.
  - `create(user, 'brl_7')` → `BadRequestException`.
  - fake throws `new MercadoPagoError(400, '…')` → `BadGatewayException`, row `cancelled`.
  - `get(otherUser, id)` → `NotFoundException`; `get(user, 'not-a-uuid')` → `NotFoundException`.
  - `get` with fake returning approved → view `credited`, balance 30000, battle push called with the character id; immediate second `get` does not call `getPayment` again.
  - pending row with `expires_at` in the past, fake still `pending` → `expired`.
  - `handleWebhook(providerId)` with fake approved → credited once; calling it twice → still one credit, one push.
- [ ] **Step 2: Write the failing controller contract test** `payments-controller-contract.test.js` (regex on `apps/api/src/modules/payments/payments.controller.ts` source, the repo's contract-test style): webhook handler carries `@SkipThrottle()` and no `AuthGuard`; the three player routes carry `@UseGuards(AuthGuard('jwt'))` and read `req.user.userId`; `app.module.ts` imports `PaymentsModule`; `payments.module.ts` wires `MERCADOPAGO_CLIENT` with a factory reading `MERCADOPAGO_ACCESS_TOKEN`.
- [ ] **Step 3: Run both, expect failure** — build, `node apps/api/test/pix-donation-service.test.js && node apps/api/test/payments-controller-contract.test.js`.
- [ ] **Step 4: Implement** service, controller, module (`imports: [forwardRef(() => BattleModule)]`), register in `app.module.ts`.
- [ ] **Step 5: Pass** both tests; also `pnpm --filter @nanommo/api build` clean and `pnpm --filter @nanommo/api lint` with no new errors in `modules/payments`.
- [ ] **Step 6: Commit** — `git commit -m "feat(api): PIX donation endpoints and Mercado Pago webhook"`.

---

### Task 6: Reconcile sweep for lost webhooks

**Files:**
- Modify: `apps/api/src/modules/payments/pix-donation.service.ts`
- Test: extend `apps/api/test/pix-donation-service.test.js`

**Interfaces:**
- Produces: `reconcilePending(): Promise<number>` (returns how many rows were credited) and `onModuleInit()` / `onModuleDestroy()` that start/stop a `setInterval` of 5 min (only when enabled; `unref()` the timer).

`reconcilePending`: inside `pg_try_advisory_lock(hashtext('pix_reconcile'))` (skip the run if not acquired; unlock in `finally`, same connection — use one `queryRunner`), select `pending` rows with `provider_payment_id IS NOT NULL` and `created_at > now() - interval '24 hours'`, oldest first, limit 50; for each: `getPayment` → `settle` → push; per-row errors logged and skipped; then mark `pending` rows past `expires_at` whose MP status is not approved as `expired` (already done by settle when MP says `cancelled`/`expired`; rows MP still reports `pending` past expiry are set `expired` here).

- [ ] **Step 1: Write the failing test cases**: two pending rows, fake approves one and keeps the other pending with past expiry → returns 1, first `credited`, second `expired`, one push; a fake that throws for one row still processes the other; with the advisory lock held by another client → returns 0 and the fake is not called.
- [ ] **Step 2: Run, expect failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Pass** — `node apps/api/test/pix-donation-service.test.js` → passed.
- [ ] **Step 5: Commit** — `git commit -m "feat(api): sweep pending PIX charges every 5 minutes"`.

---

### Task 7: Soul Shop donation dialog

**Files:**
- Create: `apps/frontend/src/app/features/soul-shop/pix-donation-dialog.component.ts` (+ `.html`, `.css`)
- Modify: `apps/frontend/src/app/features/soul-shop/soul-shop.component.ts` / `.html` / `.css`
- Modify: `apps/frontend/src/app/core/locale.service.ts` (pt entries)
- Test: `apps/frontend/src/app/features/soul-shop/pix-donation-dialog.component.spec.ts`; modify `soul-shop.component.spec.ts`

**Interfaces:**
- Consumes: `GET /payments/pix/config` → `PixConfigView`; `POST /payments/pix` `{ packageId }` → `PixPaymentView`; `GET /payments/pix/:id` → `PixPaymentView` (types from `@nanommo/shared`).
- Produces: `PixDonationDialogComponent` (selector `app-pix-donation-dialog`, standalone) with `input.required<readonly PixPackage[]>('packages')` and `output<void>('closed')`; signals `selected: PixPackageId | null`, `payment: PixPaymentView | null`, `busy`, `error`, `copied`; methods `generate()`, `copy()`, `close()`; polls `GET /payments/pix/:id` every 4000 ms while `payment().status === 'pending'` and stops on final status, on close/destroy, or at `expiresAt`.
- SoulShopComponent gains `readonly donation = signal<PixConfigView | null>(null)` loaded once in the constructor (errors → stays `null`), `readonly donating = signal(false)`.

UI (copy exact; en keys, pt values added):
- Card at the top of the Soul Shop, shown only when `donation()?.enabled`: title **"Donate and redeem STs"** / pt "Doe e resgate STs"; line "Idle Lords is free. Donations help pay for the server." / "Idle Lords é gratuito. Doações ajudam a pagar o servidor."
- Dialog step 1: the 6 packages as buttons "R$ 10 · 11,000 ST" plus a "+10%" badge when `bonusPercent > 0` (format the amount with `Intl.NumberFormat(locale, { style: 'currency', currency: 'BRL' })`, ST with the locale's grouping); note "ST are not refundable or exchangeable for money." / "ST não são reembolsáveis nem trocáveis por dinheiro."; button "Generate PIX" / "Gerar PIX" (disabled until a package is selected or while busy).
- Step 2: `<img [src]="'data:image/png;base64,' + payment.qrCodeBase64" alt="PIX QR code">`, amount → ST, countdown "Expires in mm:ss" / "Expira em mm:ss", button "Copy PIX code" / "Copiar código PIX" (→ "Copied!" / "Copiado!" for 2 s via `navigator.clipboard.writeText(qrCode)`), "Waiting for payment…" / "Aguardando pagamento…", hint "You can close this window; the ST arrive as soon as the payment is confirmed." / "Pode fechar esta janela; as ST chegam assim que o pagamento for confirmado."
- Final states: `credited` → "Thank you! +{n} ST added." / "Obrigado! +{n} ST adicionadas."; `expired` → "This PIX expired. Generate a new one." / "Este PIX expirou. Gere um novo."; `cancelled`/`rejected`/`credit_failed` → "Something went wrong with this payment. If you were charged, contact us." / "Algo deu errado com este pagamento. Se você foi cobrado, fale conosco."
- Server error messages are passed through `locale.t()` like the existing shop: add pt for "Could not create the PIX charge. Please try again in a moment." and "Too many open PIX charges".

- [ ] **Step 1: Write the failing dialog spec** (Jasmine, `ApiService` stub with `get`/`post` spies, `jasmine.clock()` for polling):
  - renders 6 package buttons; `brl_100` shows `+25%`; Generate is disabled before selecting.
  - select `brl_10`, `generate()` → `post('/payments/pix', { packageId: 'brl_10' })`; renders an `img` whose `src` starts with `data:image/png;base64,`.
  - tick 4000 ms → `get('/payments/pix/<id>')`; stub returns `credited` → text contains `11,000` (en) and polling stops (no further `get` after another 8000 ms).
  - `close()` while pending → emits `closed` and no `get` after 4000 ms.
  - `post` error with `{ error: { message: 'Too many open PIX charges' } }` → shows that message.
- [ ] **Step 2: Update `soul-shop.component.spec.ts`**: existing tests' `ApiService` stubs get `get: () => of({ enabled: false, packages: [] })`; new case: with `enabled: true` the card text "Donate and redeem STs" renders; with `enabled: false` it does not.
- [ ] **Step 3: Run, expect failure** — from `apps/frontend`: `npx tsc -p tsconfig.spec.json --noEmit` (missing component), then `npx ng test --watch=false --include='**/soul-shop/**/*.spec.ts'` when `CHROME_BIN` is available.
- [ ] **Step 4: Implement** dialog, Soul Shop card, locale entries; follow the existing Soul Shop modal styling.
- [ ] **Step 5: Pass** — same commands green; `pnpm --filter @nanommo/frontend build --configuration production` succeeds (known CSS-budget/CommonJS warnings are fine).
- [ ] **Step 6: Commit** — `git commit -m "feat(frontend): Soul Shop PIX donation dialog"`.

---

### Task 8: Operator guide and project docs

**Files:**
- Create: `docs/deployment/pix-donations.md`
- Create: `openspec/changes/add-pix-donations/` (proposal.md, tasks.md, `specs/pix-donations/spec.md` as a new capability (ADDED requirements) — follow an existing change folder's shape)
- Modify: `STATUS.md` (new dated entry at the top), `ARCHITECTURE.md` (dated decision entry), `SPEC.md` (Soul Tokens section: "There is no income … path" now has the PIX donation exception), `ENGINEERING_NOTES.md` (append: "PIX credits only via `settlePixPayment` after re-fetching from MP; webhook is `@SkipThrottle`; never log the MP token")

Guide contents (Portuguese, step by step): Checkpoint U1 steps verbatim; the three `.env` keys and where to put them (server `~/nanommo/.env`, and `apps/api/.env` locally with the `TEST-` token); local test procedure (Checkpoint U2); production go-live (Checkpoint U3); reading `[pix]` log lines with `scripts/fetch-server-logs.sh`; handling `credit_failed`, orphan and `refunded` rows (SQL to list them: `SELECT id, user_id, package_id, status, last_provider_status, created_at FROM pix_payments WHERE status IN ('credit_failed','refunded') ORDER BY created_at DESC;`; credit by hand with `/give-st <amount> <charName>`; refunds done in the MP panel).

- [ ] **Step 1: Write the docs.**
- [ ] **Step 2: Validate** — `pnpm exec openspec validate add-pix-donations --strict` → valid.
- [ ] **Step 3: Full verification run** — `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && for t in pix-packages pix-payments-migration mercadopago-client pix-settlement pix-donation-service payments-controller-contract; do node apps/api/test/$t.test.js || exit 1; done` → six "passed" lines; record the exact commands and results in the STATUS entry, stating the migration was **not** run.
- [ ] **Step 4: Commit** — `git commit -m "docs: PIX donations guide, status, architecture, spec"`.

---

### Checkpoint U2 (user + agent): local test with test credentials

1. User puts in `apps/api/.env` (local only): `MERCADOPAGO_ACCESS_TOKEN=TEST-…`, `PUBLIC_API_URL=` (empty — MP cannot reach localhost; polling covers it).
2. `pnpm dev:local` (applies the new migration to the **local** database only), log in as `p1@dev.test`, open the Soul Shop → card visible → pick R$ 5 → QR and copy-paste code appear.
3. Expected: MP test credentials create the charge but never approve it; status stays "Waiting…", and after 30 min becomes expired. Check `pix_payments` locally for the row. A forged webhook `curl -X POST localhost:3000/payments/mercadopago/webhook -H 'content-type: application/json' -d '{"type":"payment","data":{"id":"1"}}'` returns 204 and credits nothing.
4. Remove the token → card disappears.

### Checkpoint U3 (user): go-live

1. Agent merges the branch into **local `develop`** (never pushes). User ships it through their usual PR/release flow.
2. On the server `.env`: `MERCADOPAGO_ACCESS_TOKEN=APP_USR-…`, `MERCADOPAGO_WEBHOOK_SECRET=…`, `PUBLIC_API_URL=https://api.idlelords.com`.
3. Run the migration with the usual guarded procedure (`db:migrate` with consumers stopped).
4. From a game account whose e-mail differs from the MP account: donate R$ 5 → balance +5,000 ST within seconds; log line `[pix] credited …`; the payment appears in the MP panel.
5. If something fails: screenshots + `scripts/fetch-server-logs.sh` output.
