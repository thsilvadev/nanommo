# Gambit cards

## ADDED Requirements

### Requirement: Stable gambit line ids

Every gambit line SHALL carry an `id` unique within its page, assigned on save when missing and kept when the line is edited, toggled or moved. Pages saved before ids existed SHALL receive ids the first time the API reads them, without an SQL migration.

#### Scenario: Reorder keeps ids
- WHEN a player moves the third line of a page to the top and saves
- THEN every line keeps the id it had before the move.

### Requirement: The battle log names the line that fired

The V2 simulator SHALL write `payload.gambitLineId` on the attack, use_item, cast_start, use_skill and approach move events a player's gambit choice causes. Recording the id SHALL NOT change any decision, RNG draw, timing or outcome.

#### Scenario: Same outcome with and without ids
- WHEN the same snapshot and seed are simulated with and without line ids
- THEN both battles have the same events and outcome, apart from `gambitLineId`.

### Requirement: Nobody sees another player's gambits

A payload sent to a player SHALL NOT contain another player's gambit lines or any `gambitLineId` of an actor that is not that player's character, over HTTP or socket. A tournament viewer whose fighter is an actor of the match SHALL receive their own locked lines and decisions, and only them.

#### Scenario: Party member
- WHEN a party battle is sent to a member
- THEN only that member's own events carry `gambitLineId`.

#### Scenario: Tournament spectator
- WHEN a viewer who is not fighting watches a match
- THEN no event they receive carries `gambitLineId` and the view has no `own` section.

### Requirement: Cards over the arena for the player's own character

While the arena is shown and the battle on screen is not in town and has the player's character as an actor, the arena SHALL show one card per line of that player's page, in page order: the active page in grind, the locked tournament copy (read-only) in a tournament match. Otherwise no card SHALL show.

#### Scenario: Spectating
- WHEN the player watches a tournament match their character is not in
- THEN no card is shown.

### Requirement: The sweep stops on the line that fired

On each new action of the player's character (basic attack, cast start, item use, an approach for a line), a light SHALL cross the enabled cards in order and stop on the line that fired, which SHALL rise and flash until the action's visual ends. Walking steps SHALL NOT start a sweep. Without a line id a card SHALL light only when exactly one enabled card has that action; otherwise the sweep SHALL stop on no card.

#### Scenario: Duplicate lines without ids
- WHEN an old battle without ids shows an attack and two enabled attack lines exist
- THEN the sweep crosses the cards and stops on none.

### Requirement: Toggle and reorder from the cards

Outside tournament matches a click on a card SHALL turn its line on/off and a drag of at least 6 px SHALL reorder it; a drop outside the row SHALL cancel. Changes SHALL save through the Gambit editor's path and apply from the next battle, with an Undo after a reorder and a confirmation when no enabled line would deal damage.

#### Scenario: Small wobble
- WHEN the player presses a card and moves the pointer 3 px before releasing
- THEN nothing changes.
