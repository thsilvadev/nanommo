# PIX donations

## ADDED Requirements

### Requirement: Fixed donation packages

Donations SHALL be offered only as the packages defined in `@nanommo/shared`: R$ 5 → 5,000 ST, R$ 10 → 11,000, R$ 25 → 30,000, R$ 50 → 61,500, R$ 100 → 125,000, R$ 500 → 700,000. The server SHALL accept a package id and never an amount from the client.

#### Scenario: Unknown package
- WHEN a player posts a package id that is not in the catalogue
- THEN the server answers 400 and creates no charge.

### Requirement: Feature is off without credentials

When `MERCADOPAGO_ACCESS_TOKEN` is not set, the feature SHALL be disabled: `GET /payments/pix/config` SHALL report `enabled: false`, the Soul Shop SHALL hide the donation button, and creating a charge SHALL be refused. The API SHALL start normally. When the token is set but `MERCADOPAGO_WEBHOOK_SECRET` is not, the API SHALL log `[pix] MERCADOPAGO_WEBHOOK_SECRET is not set: webhook signatures are not verified`.

#### Scenario: No token configured
- WHEN the API starts without `MERCADOPAGO_ACCESS_TOKEN`
- THEN the config endpoint answers `enabled: false` and no sweep runs.

### Requirement: Charge creation

A charge SHALL be a PIX payment created at Mercado Pago with the row id as `external_reference` and `X-Idempotency-Key`, expiring 30 minutes after creation. A player SHALL have at most 3 open charges, and requesting a package that already has an open charge SHALL return that charge. If Mercado Pago refuses the creation, the row SHALL become `cancelled` and the player SHALL get a 502 without the provider's detail.

#### Scenario: Same package twice
- WHEN a player creates a charge for a package that already has an open charge
- THEN the existing charge is returned and no second charge is created.

### Requirement: Credit only after confirmation by Mercado Pago

Soul Tokens SHALL be credited only after the server re-fetches the payment from Mercado Pago and finds status `approved`, currency BRL, the expected amount and the stored provider id. The webhook body and the client SHALL NOT decide the outcome. An amount or currency mismatch SHALL mark the row `credit_failed` and credit nothing. A provider id mismatch SHALL leave the row unchanged, credit nothing and log an error.

#### Scenario: Forged webhook
- WHEN a notification names a payment id that Mercado Pago does not report as approved for one of our rows
- THEN nothing is credited and the endpoint answers 204.

### Requirement: Exactly-once credit

The credit SHALL happen in the same transaction as a conditional claim of the row (`pending`, `expired` or `cancelled` to `credited`), so duplicate webhooks, polling and sweeps credit once. An approved payment SHALL also credit a row the server had marked `expired` or `cancelled`. After commit the character SHALL receive a realtime snapshot, and the server SHALL log `[pix] credited <userId> +<st> payment <id>`.

#### Scenario: Webhook and polling race
- WHEN the webhook and a status poll settle the same approved payment concurrently
- THEN the balance rises by the package amount exactly once.

### Requirement: Recovery from transient failure

A transient error while looking up or settling a payment SHALL leave the row unsettled, so Mercado Pago's redelivery or the 5-minute sweep (single worker through the `pix_reconcile` advisory lock, rows created in the last 24 hours) settles it later. The sweep SHALL poll `pending`, `expired` and `cancelled` rows that have a provider id until Mercado Pago reports a final status, so a payment approved after expiry whose webhook was lost is still credited. A `pending` row SHALL become `expired` only after a successful Mercado Pago check past `expires_at`. A `pending` row with no provider id older than 60 seconds SHALL be cancelled.

#### Scenario: Mercado Pago unreachable during the webhook
- WHEN the lookup fails
- THEN the webhook answers 500 so Mercado Pago retries, and the row is untouched.

### Requirement: Webhook authenticity and scope

The webhook SHALL be public and exempt from rate limiting. When `MERCADOPAGO_WEBHOOK_SECRET` is set, it SHALL verify `x-signature` (HMAC-SHA256 over `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`) and answer 401 on a bad signature. Notifications that are not `payment` SHALL be ignored with 204.

#### Scenario: Bad signature
- WHEN a notification carries an invalid signature and the secret is set
- THEN the server answers 401 and does nothing else.

### Requirement: Refunds, deleted accounts and manual handling

A `refunded` or `charged_back` payment on a credited row SHALL mark it `refunded` and log a warning; Soul Tokens SHALL NOT be clawed back automatically. Deleting an account SHALL NOT delete its rows (`user_id` becomes NULL); a paid orphan row SHALL become `credit_failed` and log `[pix] orphan payment <id>`.

#### Scenario: Paid charge of a deleted account
- WHEN an approved payment belongs to a row whose `user_id` is NULL
- THEN no Soul Tokens are credited, the row is `credit_failed` and `[pix] orphan payment` is logged.
