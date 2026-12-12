# Spec Delta

## Purpose

Shared base for every Town: visual-only decor and a ground skirt beyond the walkable square, a dithered occlusion fade for your own character, William walking like the players, and an automatic cap on drawn characters.

## ADDED Requirements

### Requirement: Visual-only town decor

A Town MAY declare `decor` in `town_scenes.json` with a `skirt` (`extent` of at least 64 m, a `ground` and a `fadeTo` colour), seeded `zones` and `props`. Decor MUST be visual only: it MUST NOT enter `TownNav`, points of interest or vases, and the API MUST NOT read it. Each decor kind MUST be drawn instanced, placed deterministically from its seed. Decor MUST NOT cast shadows. The skirt MUST cover the ground from `-extent` to the square's size plus `extent` on every side, shading toward `fadeTo`, so that the flat background never shows at maximum zoom with the camera target at any corner of the square, in 16:9 and 21:9. A Town without `decor` MUST render as before. The validator MUST refuse an `extent` below 64 and tall decor kinds inside the walkable square.

#### Scenario: Aramaia at maximum zoom
- **WHEN** the camera is at maximum zoom with its target at any corner of Aramaia, in 16:9 or 21:9
- **THEN** every ground pixel is the town floor or the skirt, and no flat background colour shows

#### Scenario: Town without decor
- **WHEN** a Town has no `decor`
- **THEN** its scene, shadow box and children are the same as before decor existed

### Requirement: Occlusion fade for your own character

A tall obstacle between the camera and your own character MUST fade to about 0.25 opacity over about 200 ms using a dithered discard, not transparency, and MUST return to full opacity once it no longer hides you. Other characters MUST NOT trigger the fade. Fading one obstacle MUST NOT fade another obstacle of the same colour.

#### Scenario: Walking behind a house
- **WHEN** your character walks behind a house from the camera's point of view
- **THEN** the house dithers down while it hides you and recovers when you walk out

#### Scenario: Another player behind a house
- **WHEN** only another character is behind a house
- **THEN** the house stays opaque

### Requirement: William wanders the town

William MUST have no `npcSpot` and no `npc_william` point of interest in any Town. In every Town whose `maps.json` `npcIds` lists him, the client MUST walk him with the same deterministic wander as players, seeded from `npc:william:<mapId>`. Clicking him MUST open his menu at once and MUST move your character with a `{x, z}` target short of his live position; the client MUST NOT send him as `{npcId}`. The server is unchanged.

#### Scenario: Clicking William while he walks
- **WHEN** the player clicks William while he is walking
- **THEN** his menu opens at once, the pick follows his moving body and the character walks to a point next to him

### Requirement: Drawn-character cap per device

The Town scene MUST cap drawn characters by device tier (desktop 200, mobile or weak GPU 60), always drawing your own character, then your party, then the characters nearest the camera target and you. Characters outside the cap MUST NOT be drawn, posed or animated. Characters at low level of detail MUST NOT cast shadows and, far enough away, MUST freeze their pose.

#### Scenario: Mobile with a full town
- **WHEN** a mobile device shows a Town with 200 characters
- **THEN** at most 60 characters are drawn, yours included
