# Tasks

## 1. Data

- [x] 1.1 Add `Character.shopTitle` (varchar 40, nullable) and the forward-only migration `1801000000000-CharacterShopTitle` (written, not executed).
- [x] 1.2 Add `TownShop` and `TownRosterEntry.shop` to `@nanommo/shared`.

## 2. API

- [x] 2.1 `normalizeShopTitle` (trim, collapse whitespace, 40 max, single line, language filter) and `GET/PUT /market/shop-title`.
- [x] 2.2 Roster snapshot and single-entry rows carry `shopTitle` and the latest active listing expiry; `toEntry` builds `shop`.
- [x] 2.3 Republish the seller's town entry after placing, purchasing, cancelling and expiring listings, and after a title change.
- [x] 2.4 `sellerCharacterId` filter on `GET /market/listings`, validated as a UUID.

## 3. Client

- [x] 3.1 Shop bubble sprite in the town scene, hidden after `until` and while a chat bubble is up; picked before characters.
- [x] 3.2 Clicking the bubble opens the Market filtered by that seller.
- [x] 3.3 Market page title field (n/40 counter, preview, OK, localized errors) and the removable seller chip.

## 4. Release

- [ ] 4.1 Run the migration in production (needs the owner's OK), then deploy.
- [ ] 4.2 Manual two-character check in Sierra against a local stack with the migration applied.
