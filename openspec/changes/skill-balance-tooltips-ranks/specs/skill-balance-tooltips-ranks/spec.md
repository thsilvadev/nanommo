## ADDED Requirements

### Requirement: Staff and Rod rebalance preserves progression and histories
The catalogue SHALL define Fire Ball/Fire Blast base cast durations of 10/16 ticks, Light Wisp of 12 ticks and Light of Heaven of 8 ticks. Light Wisp SHALL deal half Magic Attack plus 20 per active rank without current-SP damage. Light of Heaven SHALL cost 30 SP per rank and have zero cooldown at every rank, retaining its healing formula. Rod SHALL start with Light of Heaven and require its rank 5 to learn Light Wisp.

#### Scenario: Existing Rod allocation
- **WHEN** the one-time migration is applied with consumers stopped
- **THEN** only Rod skill ranks and spent skill points SHALL be cleared
- **AND** mastery identities, XP, levels and other categories SHALL be preserved
- **AND** started encounters and historical snapshots SHALL retain their previous behavior

### Requirement: Comparative tooltips explain effects in human language
Skill tooltips SHALL show name/rank, role/target/element, description, comparative effects, resource metrics and special rules in a consistent order. SP, cooldown, base cast time and range SHALL use small labelled icons. Player-facing formulas SHALL use natural language. Floating item/status/crafting/skill tooltips SHALL have a common responsive width cap and viewport-aware scrolling.

#### Scenario: Healing skill preview
- **WHEN** Light of Heaven is inspected at rank zero or a learned/pending rank
- **THEN** its five base healing values and Magic Attack contribution SHALL be visible
- **AND** only the selected rank SHALL be highlighted, with pending ranks distinguished
- **AND** zero cooldown SHALL be explicitly displayed

### Requirement: Gambit actions can select a learned active rank
Use Skill SHALL offer combined skill/rank choices from rank 1 through the character's learned rank and persist an explicit integer skillRank. The server SHALL reject ranks the owner has not learned, including at deferred-intent application. Cost and rank-dependent effects SHALL use the selected rank independently for each action, while cooldown remains shared by skill ID.

#### Scenario: Efficient lower-rank action
- **WHEN** rank 5 is learned but only rank 1 is affordable and the Gambit selects rank 1
- **THEN** the action SHALL be legal using rank 1 cost and effects
- **AND** its cast/action history SHALL identify rank 1

#### Scenario: Reset and legacy compatibility
- **WHEN** a saved explicit rank becomes unavailable after reset
- **THEN** the editor SHALL retain the selected skill/rank and show a warning
- **AND** combat SHALL skip it using normal Gambit fallthrough
- **AND** old actions without skillRank SHALL retain their maximum-learned-rank behavior
