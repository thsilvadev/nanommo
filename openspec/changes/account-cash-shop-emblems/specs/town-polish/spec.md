## ADDED Requirements

### Requirement: Resume town wandering after manual movement
A manually moved Character MUST wait 30 seconds after arriving before resuming autonomous wandering.

#### Scenario: Manual move finishes
- **WHEN** the Character reaches the selected point
- **THEN** it remains there for 30 seconds and then resumes wandering

### Requirement: AutoParty is paused outside settled grind maps
Automatic matching and accepted automatic invitations MUST NOT form a party in a town or during travel. The opt-in remains enabled and resumes on a settled grind map. Existing automatic town parties MUST be dissolved at a safe boundary; manual parties are unaffected.

#### Scenario: Leader leaves an automatic party's map
- **WHEN** the leader leaves and at least two members remain
- **THEN** the departing leader leaves, a remaining member becomes leader, and the remaining party stays together

### Requirement: Craft progress stays visible
Cooking, alchemy and blacksmith dialogs MUST keep active progress visible while the recipe list scrolls.

#### Scenario: Craft starts from a recipe low in the list
- **WHEN** the player starts the craft
- **THEN** its progress remains visible without scrolling back to the top
