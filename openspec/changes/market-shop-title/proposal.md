# Proposal

## Why

Players want a light merchant culture in town without competing with the Market. A short "lojinha" (shop) title over a character's head, shown only while they actually sell something, advertises their listings and links straight to them.

## What Changes

- New nullable `characters."shopTitle" varchar(40)` column (forward-only migration `1801000000000-CharacterShopTitle`, written, not executed).
- `GET /market/shop-title` and `PUT /market/shop-title { title }`: trimmed, whitespace collapsed, at most 40 characters, single line; an empty title clears it; prohibited language (`containsProhibitedLanguage(title)`, the chat filter) is refused with `400 PROHIBITED_SHOP_TITLE`.
- `TownRosterEntry.shop?: { title, until } | null`, filled only with a title and an active sell listing; `until` is the latest active listing expiry so the client hides the bubble when listings expire without an event. The entry is republished when the title changes and when a listing is placed, purchased, cancelled or expired.
- `GET /market/listings?sellerCharacterId=<uuid>` filters by seller (a non-UUID is a 400).
- Town scene: a gold merchant bubble with a `$`, bigger than the chat bubble, hidden while the character's chat bubble is up; clicking it opens `/play/market?seller=<id>&sellerName=<name>`.
- Market page: "Your shop title" field with an n/40 counter, a live plate preview and OK; a removable "{name}'s shop ×" chip when filtered by seller.

## Capabilities

### New Capabilities

- market-shop-title: Shop title storage, validation, endpoints and the Market seller filter.
- town-shop-bubble: The roster `shop` field and the bubble drawn over characters in town.

## Impact

- API: `MarketModule` imports `PresenceModule` (TownRosterService). Market mutations call a best-effort roster refresh after commit.
- Database: one additive nullable column; the migration must be run before the API version that reads `shopTitle` is deployed.
