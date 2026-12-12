# Proposal

## Why

Caelum's high walls are wide fortress walls, but the Town walk grid is 2D and nobody can climb. Players should be able to go through a big arched door in the wall, climb an internal staircase and walk the top, seen by everyone in the same place.

## What Changes

- **Navigation levels.** A Town scene may declare `decks`: raised walkable strips with a height and one stair (a door on the ground, a landing on the deck, a fixed transit time). The ground grid and every ground-only API are unchanged.
- **Movement between levels.** A walk between levels goes to the stair, vanishes for the transit time (Caelum: 4 s) and continues on the other level. It applies to click-to-move and to idle wandering.
- **Protocol.** `town:move` accepts an optional `level` next to `{ x, z }`. A stored move may carry `fromLevel`/`toLevel`, and a wake record may carry `level`. Missing means the ground.
- **Caelum.** One deck on top of both high walls, its door in the inner face of the left wall, and four archer posts visited now and then by wanderers.

## Impact

- Shared: `TownSceneDef.decks`, `TownPoi.level`, `TownMove.fromLevel`/`toLevel`, `TownWakeFrom.level`, `TownPose.y`/`level` and the `stairs` state; `TownNav.route`, `nearestReachableOn`, `walkableOn`, `deckAt`; `positionAt` and `townMoveArrival` follow routes; validator rules for decks.
- API: `TownRosterService.move` validates the level; sleep, emote and wake records keep it. No migration: old Redis states have no level and stay valid.
- Frontend: characters are drawn at the pose height and hidden in the stair; a click raycasts the walls first (`walkPoint`, which replaces `groundPoint`).
- Compatibility: Towns without decks keep byte-identical poses. An older client ignores the level and draws a character on the wall at ground height until it reloads.
