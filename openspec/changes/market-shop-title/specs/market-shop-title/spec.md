# Spec Delta

## ADDED Requirements

### Requirement: Players can set a validated shop title

The API MUST let the authenticated player's character read and set a shop title through `GET /market/shop-title` and `PUT /market/shop-title`. The character MUST be resolved from the JWT user, never from a client-sent character id. The title MUST be trimmed and its whitespace runs collapsed; an empty result MUST clear it (`null`). A title longer than 40 characters MUST be refused with `400 SHOP_TITLE_TOO_LONG`, a non-string or a title with a line break with `400 SHOP_TITLE_INVALID`, and a title with prohibited language with `400 PROHIBITED_SHOP_TITLE`.

#### Scenario: Save a padded title
- **WHEN** a player saves `"  Poções   do  Zé "`
- **THEN** the stored title is `"Poções do Zé"` and the response is `{ shopTitle: "Poções do Zé" }`

#### Scenario: Clear the title
- **WHEN** a player saves a whitespace-only title
- **THEN** the stored title is `null`

#### Scenario: Refuse prohibited language
- **WHEN** a player saves a title the language filter blocks
- **THEN** the API answers `400 PROHIBITED_SHOP_TITLE` and the stored title does not change
- **AND** the Market page shows a friendly localized message

### Requirement: Market listings can be filtered by seller

`GET /market/listings` MUST accept `sellerCharacterId`. A valid UUID MUST restrict the results to that seller's active listings; any other value MUST be a `400`.

#### Scenario: Open a seller's shop
- **WHEN** the Market page opens with `?seller=<id>&sellerName=<name>`
- **THEN** it requests listings with `sellerCharacterId=<id>` and shows a "{name}'s shop ×" chip
- **AND** removing the chip clears the query parameters and lists every seller again
