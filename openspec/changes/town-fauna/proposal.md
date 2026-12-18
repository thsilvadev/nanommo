# Proposal

## Why

The towns are lived in by players and NPCs only. Animals that react to the players (a chicken that runs from you, a dog that follows whoever carries meat) make a town feel alive, but only if every player sees the same animal in the same place.

## What Changes

- **Server-driven animals.** A Town scene may declare `fauna`. A new API module runs a light loop (500 ms) for each Town with fauna and at least one online character. One API instance owns a Town at a time, through a Redis lock renewed every tick. Each species has a pure brain function (state, context) → new state, with every random number drawn from Mulberry32.
- **Legs.** Each decision is a leg `{ animalId, rev, from, to, startAt, endAt, gait, sound?, followId? }` broadcast as `town:fauna` on the Town's socket room. Joining clients get every animal's current leg (`town:fauna:snapshot`, and a `fauna` field in the Town roster snapshot). Clients pose an animal with the shared `faunaPoseAt` from the server clock.
- **Only online characters count** for fleeing and following; offline, sleeping, in-stairs or deck-top characters are ignored. A follower picks the online character carrying the most of an item, counting the carried inventory only (never the warehouse), queried at most every 10 s per Town. Only the character id is published, never a quantity.
- **Only the monkey is clickable.** Clicking any other animal does nothing. Clicking Aramaia's monkey while it is on the ground sends `town:faunaClick`; the server makes it scream, run to the nearest column and climb it, seen by everyone (at most one accepted click per character every 2 s, one flee per 5 s, ignored clicks are silent).
- **First two animals.** Sierra's chicken always flees players, flies into its coop (outside the walkable square) when cornered and comes out after exactly 2 minutes. The Outpost's dog always follows the online character carrying the most `mat_meat`, and barks now and then.

- **Three more animals (S12).** Caelum's cat wanders round the fountain plaza and, when someone online carries the most `mat_milk`, sometimes follows them for 30-90 s, then ignores them for 60-180 s; it meows. Kwaiouá's macaw pair (one entry drawn as two birds) flies between six giant-tree crowns, screams on take-off, and now and then hides for 1-4 h (absolute deadline kept in Redis). Aramaia's monkey roams, climbs the columns and hides up there, rides a unicycle, follows a random online player and pokes them, and flees up a column when clicked.

## Impact

- Shared: `TownFaunaDef`, `TownFaunaLeg`, `faunaPoseAt`, `TownSceneDef.fauna`; validator rules for fauna (`itemIds` option).
- API: `TownFaunaModule` (`TownFaunaService`, `FaunaHolders`, brains); `TownRosterService.onlinePoses`; the gateway relays `town:fauna`, emits `town:fauna:snapshot` on connect and adds `fauna` to Town roster snapshots. No migration: the state lives in Redis (`town:fauna:<mapId>`, lock `town:fauna:lock:<mapId>`).
- Frontend: `TownStore.fauna` (highest rev per animal), `TownFauna` renderer in the Town runtime, three sounds on the effects channel.
- Assets: `assets/fauna/chicken.glb`, `dog.glb`, `cat.glb`, `macaw.glb`, `monkey.glb` (CC-BY, credited), `sounds/fauna_*.mp3` (public domain / CC0; the macaw and monkey cuts are CC BY-SA 4.0, listed in `UNLICENSED_ASSETS_README.txt`); pipeline in `tools/fauna-assets/`.
- Protocol: `town:faunaClick { animalId }` → `{ accepted }`; clicks wait in `town:fauna:clicks:<mapId>` for the town owner's next tick.
