# Raids Specification

## ADDED Requirements

### Requirement: A raider can join a solo encounter
When a solo battle is generated, the server SHALL roll the main monster's raid candidates for that map and, on success, simulate both monsters in the same battle. A battle without a raider SHALL be identical to one generated before this change.

#### Scenario: Reserved encounter survives a loadout edit
- **GIVEN** a reserved encounter with a raider
- **WHEN** the queue is rebuilt after an equipment or gambit change
- **THEN** the same main monster and the same raider are fought

### Requirement: Both monsters are rewarded
A won raid SHALL grant the XP and drops of both monsters and count both for quests, and SHALL advance the map's encounter sequence once.

#### Scenario: Bandit and Dire Wolf defeated
- **WHEN** the character wins
- **THEN** the XP is the sum of both rewards
- **AND** a quest for Dire Wolves progresses by one

### Requirement: Fleeing rolls against every living foe
A flee attempt SHALL roll once per living monster aiming at the character and succeed only when every roll succeeds. A successful flee SHALL grant no reward.

#### Scenario: Main monster already dead
- **GIVEN** the main monster is dead and the raider is alive
- **WHEN** the character attempts to flee
- **THEN** only the raider's roll decides
- **AND** success grants nothing for the dead monster

### Requirement: Dodging a pair before combat
While gathering or traveling, the character SHALL avoid the encounter only when every aggressive monster in it is dodged.

#### Scenario: Passive main monster with an aggressive raider
- **GIVEN** a Moonleaf Arcanist accompanied by a Giant Spider
- **WHEN** the dodge against the spider fails
- **THEN** the character fights both

### Requirement: Raids are limited and announced
Every raid candidate SHALL have a chance of at most 5 and a lower level than its main monster when its chance is above 0. The System feed SHALL announce a raider when its battle starts.

#### Scenario: Announcement
- **WHEN** a battle with a Bandit and a Dire Wolf starts
- **THEN** the System feed shows "A Dire Wolf joins the Bandit!"
