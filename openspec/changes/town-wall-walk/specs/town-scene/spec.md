# Spec Delta

## Purpose

Raised walkable levels in a Town scene (Caelum's wall top), joined to the ground by a stair, with the same deterministic movement on the server and on every client.

## ADDED Requirements

### Requirement: Raised decks joined to the ground by a stair

A Town scene MAY declare decks: walkable strips at a height, each with one stair made of a ground door, a landing on the deck and a fixed transit time. The only way between the ground and a deck MUST be its stair. A character in the stair MUST NOT be drawn, and MUST reappear at the other end after exactly the transit time. The catalogue validation MUST refuse a deck whose door is not a free ground cell reachable from the spawn, whose landing is outside the deck, or whose strips leave the Town, and a point of interest naming an unknown deck or lying outside it.

#### Scenario: Climbing the wall
- **WHEN** a character on the ground is sent to a point on top of Caelum's wall
- **THEN** every client shows it walking to the arched door, vanishing for 4 s, appearing on the wall top and walking to the point

#### Scenario: Coming back down
- **WHEN** a character on the wall top is sent to a point on the ground
- **THEN** it walks to the landing, vanishes for 4 s, appears at the door and walks to the point

### Requirement: Town movement carries a level

`town:move` MUST accept an optional `level` with `{ x, z }`. The server MUST refuse a level that is not a deck of that Town with `INVALID_TARGET`, and MUST snap a deck target to that deck's nearest walkable point. The stored move MUST record the level of both ends when either is a deck. `/sleep`, emotes and waking MUST keep the character on the level where it is. A client MUST send the deck's level when the player clicks the wall top, its merlons or within 1 m below the top, and a ground point in front of the wall when the click lands lower on the wall face.

A click made while the character is in the stair MUST continue the transit, or turn it back when the target is on the level it left, and MUST NOT start it over. `/sleep` and emotes given in the stair MUST hold the character at the nearer end. A deck MAY declare areas that can be crossed but MUST NOT be a destination.

#### Scenario: Clicking again in the stair
- **WHEN** the player clicks another point of the wall top 2 s into the climb
- **THEN** the character appears on the wall top 2 s later and walks to the new point

#### Scenario: Unknown level
- **WHEN** a client sends `town:move` with a level that the Town does not have
- **THEN** the server answers `INVALID_TARGET` and the character does not move

#### Scenario: Sleeping on the wall
- **WHEN** a character types `/sleep` on the wall top and another player opens the Town later
- **THEN** the character is seen lying on the wall top

### Requirement: Compatibility with ground-only records

A move, wake record or point of interest without a level MUST mean the ground. A Town without decks MUST produce the same positions as before levels existed.

#### Scenario: Old records
- **WHEN** the server reads a move stored before levels existed
- **THEN** the character walks on the ground exactly as before

### Requirement: Wanderers visit the archer posts

Idle wandering MUST be able to choose points of interest on a deck, at a low weight, and MUST fit the stair transit in the normal wander leg. A character that resumes wandering after a click or a wake, on a walk that involves a deck, MUST take more legs rather than run to fit one.

#### Scenario: A guard on the wall
- **WHEN** a wandering character picks an archer post
- **THEN** it climbs the stair, stands at the post looking outward, and later comes down by itself
