## ADDED Requirements

### Requirement: Vendor sale staging
The game SHALL stage up to 12 whole inventory stacks per selected vendor and commit the sale atomically after confirmation. Stock and sale selection each occupy four columns and three rows. The confirmation bar remains visible and its button is disabled when the selection is empty.

#### Scenario: Stage an inventory stack
- **WHEN** the player drags a valid pile into the sale grid or selects Sell from Item Actions
- **THEN** the pile appears immediately in the sale grid and remains at 20% opacity in Inventory until deselected or sold
- **AND** opening confirmation shows the total without a network request

#### Scenario: A selected stack changes before confirmation
- **WHEN** any submitted stack or the quoted total differs at settlement
- **THEN** the server rejects the sale without destroying items or granting gold

### Requirement: Item actions and queued stack splitting
The game SHALL expose contextual Inventory actions and revalidate in-battle split requests after payout.

#### Scenario: The last free slot is filled by a battle drop
- **WHEN** a deferred split is processed after a drop occupies the last free slot
- **THEN** only the split fails and the game emits a red System error

#### Scenario: Open the split dialog
- **WHEN** the player Ctrl+clicks a valid stack or selects Split stack
- **THEN** the dialog defaults to half the stack rounded down

### Requirement: Quest-only item lifecycle
The game SHALL cap each quest-only grant to the active objective requirements and forbid ordinary discard, split, trade, vendor sale and storage deposit.

#### Scenario: Abandon an active quest
- **WHEN** the player abandons an active quest instance
- **THEN** the server removes that instance's quest-only stacks

#### Scenario: Reach the required number of quest drops
- **WHEN** a quest owner has enough items for the objective
- **THEN** subsequent combat or Gathering rewards grant no additional units for that objective

### Requirement: Explicit stack merging
The game SHALL merge otherwise compatible instances of the same item up to the inventory stack cap, preserve excess in the source, and apply the lower NPC unit resale value if prices differ. Food uses the catalogue price regardless of origin.

#### Scenario: Merge returned legacy Bread with newer Bread
- **WHEN** a player drops a legacy Bread stack onto a newer Bread stack
- **THEN** the target fills up to 20, the excess remains in the source, and Bread has the catalogue NPC value of 2 G per unit
