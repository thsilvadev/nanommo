# Game windows

## ADDED Requirements

### Requirement: Character windows

Attributes with Stats (C), Mastery (S), Professions (P), Quests (Q) and Emblems (E) SHALL be windows, available on every page of the play shell.

#### Scenario: Reading quests during a battle
- WHEN the player presses Q in the arena
- THEN the quests open over the scene and the battle stays on screen.

### Requirement: Drafts outlive the window

Attribute and mastery points chosen but not applied SHALL still be there when the window is closed and opened again. They SHALL be cleared for another character.

#### Scenario: Closing before applying
- WHEN the player adds two points to STR, closes the window and opens it again
- THEN the two points are still marked and not yet applied.

### Requirement: Points to spend

A window button SHALL show a dot, and say so in its label, while the character has points to spend there.

#### Scenario: Spending the last point
- WHEN the last attribute point is applied
- THEN the dot on the attributes button goes away.

### Requirement: Open windows stay current

Professions and Quests SHALL refresh while open, and Quests SHALL show a quest taken from an NPC without being reopened.

#### Scenario: Taking a quest
- WHEN the Quests window is open and the player accepts a quest
- THEN the quest appears in it.

### Requirement: Gambits page and old links

The Character page SHALL be the Gambits page. A link to an old Character tab SHALL open Play with the matching window.

#### Scenario: Link to the quests tab
- WHEN the player opens `/play/character?tab=quests`
- THEN Play is shown with the Quests window open.

### Requirement: Bag outside Play

The inventory window SHALL be available on every page of the play shell except Market, which shows its own grid.

#### Scenario: Equipping on the Gambits page
- WHEN the player drags an item from the bag to an equipment slot on the Gambits page
- THEN the item is equipped.
