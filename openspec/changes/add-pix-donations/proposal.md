# PIX donations that buy Soul Tokens

## Why

The owner pays for the server and wants players to be able to chip in. Soul Tokens (ST) had no income path; a "Donate and redeem STs" button on the Soul Shop lets a player pay by PIX and receive ST automatically (R$ 1 = 1,000 ST, with bonuses on bigger packages), with no human in the loop.

## Scope

1. Shared catalogue `PIX_PACKAGES` (`packages/shared/src/pix-donations.ts`): R$ 5 → 5,000; 10 → 11,000; 25 → 30,000; 50 → 61,500; 100 → 125,000; 500 → 700,000.
2. Forward-only migration `1801600000000-PixPayments` (table `pix_payments`; `user_id` is `ON DELETE SET NULL`). Written, not run.
3. `modules/payments`: `MercadoPagoClient` (thin `fetch`), `PixDonationService`, `settlePixPayment`, `PaymentsController` (`GET /payments/pix/config`, `POST /payments/pix`, `GET /payments/pix/:id`, public `POST /payments/mercadopago/webhook`).
4. Frontend: donation card and PIX dialog (QR, copy-paste code, polling) on the Soul Shop, en/pt strings.
5. `creditSoulTokens` uses the CTE form so TypeORM returns the rows (also fixes the GM `/give-st` balance message).
6. Operator guide `docs/deployment/pix-donations.md`.

## Non-goals

- Card, boleto, subscriptions, invoices.
- A refund flow in the UI; refunds and chargebacks are handled by hand, and ST are not clawed back.
- The in-game `/admin` panel (stage 2, planned separately).
- No deployment; the migration is not run. Without `MERCADOPAGO_ACCESS_TOKEN` the feature is off.
