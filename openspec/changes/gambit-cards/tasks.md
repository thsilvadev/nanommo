# Tasks

- [x] 1. Engine records `gambitLineId` on the events of a gambit choice (log-only; outcomes identical with and without ids).
- [x] 2. Stable line ids on every save path, lazy backfill on read, ids at tournament lock.
- [x] 3. Privacy: strip line ids for non-owners (party, party history, tournament HTTP/socket); `match.own` and `tournament:own-decisions` for the viewer's own fighter.
- [x] 4. Card model, shared line warnings (editor and cards), readable colored line sentence (en/pt).
- [x] 5. Decision timeline and sweep projection.
- [x] 6. Cards store: coalesced saves through the editor's path, pending state, undo, no-damage guard.
- [x] 7. Card bar in the arena HUD slot, tournament wiring, docs.
