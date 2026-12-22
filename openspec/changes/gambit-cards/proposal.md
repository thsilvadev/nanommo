# Gambit Cards: the gambit loop made visible in the arena

## Why

"Top to bottom, the first line whose condition is true and whose action is legal fires" is hard to grasp from the Gambit editor. A row of small cards over the battle arena, one per line of the player's own page, that visibly runs the loop on every decision of their character and stops on the line that really fired, teaches the order by watching a few fights. The same cards let the player turn lines on/off and reorder them without opening the editor.

## Scope

1. Stable line ids: every gambit line gets an `id` on every save path (pages, party pending saves, tournament lock), backfilled lazily on read. No SQL migration.
2. The V2 engine records `payload.gambitLineId` on the events a gambit choice causes (attack, use_item, cast_start, use_skill, approach move). Log-only: decisions, RNG draws, timings and outcomes do not change.
3. Privacy: line ids are stripped from every event whose actor is not the receiving player's character (party projection, party battle history, tournament HTTP and socket). A tournament viewer who fights in the match gets their own locked lines and decisions privately (`match.own`, socket `tournament:own-decisions`).
4. Client: a card bar in the arena's bottom-left HUD slot. One sweep per new action of the player's character (never on walking steps); the winner rises and flashes while its action plays; blue/red by condition scope; ⚠️ when the line can't fire; dashed + clock while a change is pending; click toggles, drag reorders (6 px threshold, drop outside cancels, Undo toast), saves through the editor's path; read-only in tournament matches.
5. Only the player's own cards: grind (solo and party) and tournament matches their character fights in. Never in town, never for a battle they are not in, never when the arena is hidden.

## Non-goals

- Mobile / touch (discontinued for now; findings in `technical_debts/gambit-cards-mobile/`).
- Editing conditions or actions from the cards.
- Showing why a skipped line did not fire (the log does not carry it).

Full design: `docs/superpowers/specs/2026-12-21-gambit-cards-design.md`.
