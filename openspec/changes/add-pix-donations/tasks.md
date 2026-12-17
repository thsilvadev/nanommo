## 1. Shared and data
- [x] 1.1 `PIX_PACKAGES`, `findPixPackage`, view types in `@nanommo/shared`
- [x] 1.2 Migration `1801600000000-PixPayments`
- [x] 1.3 `creditSoulTokens` in CTE form

## 2. API
- [x] 2.1 `MercadoPagoClient` and webhook signature check
- [x] 2.2 `settlePixPayment` (re-fetch, exactly-once claim, orphan, refund)
- [x] 2.3 `PixDonationService` (create, get with reconcile, webhook, 5-minute sweep)
- [x] 2.4 `PaymentsController` (webhook `@SkipThrottle`, 204)

## 3. Frontend
- [x] 3.1 Soul Shop donation card and PIX dialog, en/pt strings

## 4. Docs and validation
- [x] 4.1 `docs/deployment/pix-donations.md`, STATUS, ARCHITECTURE, SPEC, ENGINEERING_NOTES
- [x] 4.2 `apps/api/test/{pix-packages,pix-payments-migration,mercadopago-client,pix-settlement,pix-donation-service,payments-controller-contract,account-wallet-credit}.test.js`
- [ ] 4.3 Go-live: user runs migration and the R$ 5 end-to-end donation (guide U3)
