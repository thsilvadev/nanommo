## Design

The inventory menu reuses the existing actions and dispatches a durable split intent. Battle settlement applies the intent after payouts using a savepoint for validation failures.

VendorStore stages exact inventory rows using the local catalogues and shared NPC pricing. TownService validates and commits the selection under the character lock after confirmation.

Quest-only grants and cleanup stay in QuestService. Generic inventory operations use the catalogue flag to deny disposal and trade.
