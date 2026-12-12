# Spec Delta

## ADDED Requirements

### Requirement: Town roster entries carry the shop

A town roster entry MUST carry `shop: { title, until }` when the character has a shop title and at least one active sell listing (`status = 'active'`, `expiresAt` in the future, `escrowedItemQuantity > 0`), where `until` is the latest such expiry in epoch milliseconds; otherwise `shop` MUST be `null`. The server MUST republish the entry when the title changes and after a listing is placed, purchased, cancelled or expired. Clients MUST treat a missing `shop` as no shop.

#### Scenario: Last listing sold
- **WHEN** a buyer purchases the seller's last remaining listing quantity
- **THEN** the seller's town entry is republished with `shop: null`

### Requirement: A shop bubble shows over sellers in town

The town scene MUST draw a gold merchant bubble with a `$` and the title (at most two lines, bigger than the chat bubble) over a character whose entry has `shop`, online or asleep, standing or walking. It MUST hide once the server clock reaches `until`, without waiting for a roster push, and MUST hide while that character's chat bubble is up, returning when it goes. Clicking it MUST open the Market filtered by that seller.

#### Scenario: Listings expire by time
- **WHEN** the server clock passes `until`
- **THEN** the bubble hides with no roster event

#### Scenario: Chat hides the bubble
- **WHEN** the seller says something in chat
- **THEN** the shop bubble hides while the speech bubble is up and shows again after it fades
