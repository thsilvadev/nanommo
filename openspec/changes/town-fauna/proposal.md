# Proposal

## Why

The towns are lived in by players and NPCs only. Animals that react to the players (a chicken that runs from you, a dog that follows whoever carries meat) make a town feel alive, but only if every player sees the same animal in the same place.

## What Changes

- **Server-driven animals.** A Town scene may declare `fauna`. A new API module runs a light loop (500 ms) for each Town with fauna and at least one online character. One API instance owns a Town at a time, through a Redis lock renewed every tick. Each species has a pure brain function (state, context) → new state, with every random number drawn from Mulberry32.
- **Legs.** Each decision is a leg `{ animalId, rev, from, to, startAt, endAt, gait, sound?, followId? }` broadcast as `town:fauna` on the Town's socket room. Joining clients get every animal's current leg (`town:fauna:snapshot`, and a `fauna` field in the Town roster snapshot). Clients pose an animal with the shared `faunaPoseAt` from the server clock.
- **Only online characters count** for fleeing and following; offline, sleeping, in-stairs or deck-top characters are ignored. A follower picks the online character carrying the most of an item, counting the carried inventory only (never the warehouse), queried at most every 10 s per Town. Only the character id is published, never a quantity.
- **Not clickable.** Clicking an animal does nothing.
- **First two animals.** Sierra's chicken always flees players, flies into its coop (outside the walkable square) when cornered and comes out after exactly 2 minutes. The Outpost's dog always follows the online character carrying the most `mat_meat`, and barks now and then.

## Impact

- Shared: `TownFaunaDef`, `TownFaunaLeg`, `faunaPoseAt`, `TownSceneDef.fauna`; validator rules for fauna (`itemIds` option).
- API: `TownFaunaModule` (`TownFaunaService`, `FaunaHolders`, brains); `TownRosterService.onlinePoses`; the gateway relays `town:fauna`, emits `town:fauna:snapshot` on connect and adds `fauna` to Town roster snapshots. No migration: the state lives in Redis (`town:fauna:<mapId>`, lock `town:fauna:lock:<mapId>`).
- Frontend: `TownStore.fauna` (highest rev per animal), `TownFauna` renderer in the Town runtime, three sounds on the effects channel.
- Assets: `assets/fauna/chicken.glb`, `dog.glb` (CC-BY, credited), `sounds/fauna_*.mp3` (public domain / CC0); pipeline in `tools/fauna-assets/`.
