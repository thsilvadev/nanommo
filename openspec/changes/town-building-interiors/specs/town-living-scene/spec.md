# Spec Delta

## Purpose

Town structures with an inside: walls that block only along their band with a door gap, an interior revealed when your own character comes to the door, and the Outpost tower rebuilt on it.

## ADDED Requirements

### Requirement: Buildings with interiors

A Town MAY declare `building` obstacles with an `id`, a `rect` or `round` footprint, a `wallHeight`, an optional `wallThickness` and a `door`. The shared `TownNav`, used by both the API and the client, MUST block only the wall band and MUST leave a gap at the door, so the interior is walkable and click-to-move reaches it through the door on both sides. The door's outward normal MUST face screen-south (within 45 degrees of world (1,1)), and every building MUST have an interior cell reachable from spawn. Smashing Spree vases MUST NOT be placed inside a building.

#### Scenario: Clicking inside a closed building
- **WHEN** the player clicks a ground point inside a building
- **THEN** the server and the client route through the door to that point and do not snap it outside

#### Scenario: Door facing away from the camera
- **WHEN** a building's door points screen-north
- **THEN** the validator reports that the door must face screen-south

### Requirement: Interior NPCs are quest givers only

An NPC standing inside a building MUST carry `npcSpots.<id>.interior` naming that building. Only NPCs that give a quest (`quests.json` `giverNpcId`) MAY be interior NPCs, and `storage` MUST always stand outside. The validator MUST report any violation.

#### Scenario: Storage inside a building
- **WHEN** a Town puts `storage` inside a building
- **THEN** the validator reports that Storage must stand outside

### Requirement: Interior reveal for your own character

When your own character is within 4 m of a building's door centre or inside its interior, the building's roof and camera-facing walls MUST dither down to about 0.15 opacity; they MUST close again only beyond 4.5 m, so standing in the doorway never flickers. Other characters MUST NOT trigger the reveal. A building that holds your character when the scene opens MUST start revealed. While a building is closed, its interior NPCs MUST NOT be pickable in the scene; the "Talk to:" selector MUST still open any NPC.

#### Scenario: Walking to the Outpost door
- **WHEN** your character walks up to the Outpost tower door
- **THEN** the camera-facing shell dissolves and the plank floor, spiral stair, barrels and brazier show inside

#### Scenario: Far from the tower
- **WHEN** your character is far from the tower and outside it
- **THEN** the tower stays closed, whoever else is inside

### Requirement: Outpost tower with an interior

The Outpost tower MUST be a round `building` of radius 6.5 and height of at least 80, so its top never shows on screen, with its door facing screen-south. Storage, Mailbox and Father Marcelus MUST stand outside near the door, each with a point of interest within 3 m; the tower interior MUST hold no NPC and MAY hold low-weight wander points of interest. The Outpost MUST have a decor skirt of at least 64 m so the flat background never shows.

#### Scenario: Outpost at maximum zoom
- **WHEN** the camera is at maximum zoom with its target at any corner of the Outpost
- **THEN** the skirt and the fog fill the frame and no flat background colour shows
