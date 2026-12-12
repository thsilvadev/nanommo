# Tournament alpha — design

## Intent and scope

Create a continuous, server-authoritative spectator tournament for Idle Lords. Players prepare independent clones, watch one 5v5 match at a time, and wager Soul Tokens. Tournament activity must not interrupt the original character's Grind or consume its equipment or inventory. This is an alpha, but tournament progression, combat, betting, champion persistence and recovery must work end to end.

Out of scope: spectator statistics, live character information HUD, AI Incarnation, advertising, spectator income, extra tournament Gambit pages and tournament prize sources beyond betting rake. A minimal roster, build reveal, wager and result presentation is in scope. The arena is a large square grey floor, reusing the existing Grind battle camera, visuals and presentation where possible.

## Approaches and choice

1. Extend the current deterministic group combat engine to support characters on both sides, and put orchestration behind a battle adapter. This is the selected direction: preserve existing Gambits and combat rules, while keeping the tournament independent of a particular engine.
2. Build a separate simplified tournament simulator. This would produce earlier visuals at the cost of duplicated and divergent combat behavior; rejected.

Run the tournament as a distinct logical module with a dedicated simulation worker process and a durable queue backed by match rows. Initially share the host, PostgreSQL and Redis with the MMORPG; keep a clear interface so that the worker can later move into its own container or service. One worker suffices for the single active match. Do not assume queue concurrency alone isolates synchronous CPU work. The main backend owns characters, equipment, currencies, wagers and payouts. The tournament owns bracket, preparation, frozen clones, champion, match schedule and official match results. Cross-boundary messages must be versioned, durable and idempotent. This separation does not claim physical resource isolation on a shared host.

## Continuous lifecycle

A tournament has eight color teams of five: Yellow vs Green, White vs Black, Purple vs Brown, Blue vs Red. The seven knockout matches run serially; the bracket winner challenges the current Idle Lords in an eighth match. Champions are excluded from the 40-person draw and defend their title using the exact winning frozen clones, even if BOTs or the players are offline. If there is no previous champion, the bracket winner becomes the first champion without a grand final.

Afterward show `Hail the Idle Lords! {X}-time(s) champions!` for 30 seconds, then immediately start the next tournament. Track consecutive title defenses as part of champion state. Present teams and minimal character information throughout formation; reveal complete frozen builds after preparation.

All player characters are eligible, regardless of level, online status or registration; no level-30 gate. Choose players before BOTs. If there are at most 40 eligible non-champion player characters, include all; otherwise draw without replacement, with weight 1.5 for online and 1 for offline at the draw. Presence is sampled at draw time. Fill missing positions with BOTs, clearly labeled `BOT <name>` and displayed in a greyer color. BOTs use valid independent tournament builds and lock in early. Champion slots are separate, so up to 45 distinct combatants may be needed.

## Preparation and clone

Immediately after selection randomly redistribute the available skill points independently within each Mastery category, preserving category level and total earned points, including unspent points and respecting prerequisites and rank limits. This allocation is fixed for the tournament. At formation, show every team's members and highest-level Mastery; show tied highest categories together. Notify selected players in browser and system chat.

Preparation lasts at most five minutes. A dedicated basic HUD, reusing existing components, lets a player inspect tournament Masteries, select gear, courtesy consumables and tournament Gambit. Equipped items, inventory and storage items are eligible, including newly acquired items during preparation; choosing gear does not alter the Grind loadout. Hand equipment determines the relevant randomized tournament Mastery. Lock-in is irrevocable and freezes the participant's configuration for allies to plan around; only teammates see lock-in status. Copy the full relevant item data at lock-in without reserving the original item, so later sale, movement or upgrade cannot change the clone. BOTs lock early. Preparation closes when all participants lock or the deadline arrives; at the deadline freeze all remaining configurations even if their Gambits have alerts. Notify each fighter one minute before each match, including later rounds and title defense; the system-chat message is blue and says `Você lutará no torneio em 1 minuto pelo time {cor do time}!`. Browser notifications follow existing permission and subscription behavior.

After preparation closes, create level-99 clones with six base attributes of 5 and 490 allocatable points. Preserve equipment rolled attribute bonuses as guaranteed allocations within that pool; clear other equipment combat stats and distribute the remainder randomly. Cap guaranteed allocation to 490. Copy the frozen appearance, chosen gear, randomized relevant Mastery and skill build, Tournament Gambit and courtesy loadout. Freeze the resulting build for the entire tournament; a champion keeps the winning frozen build for subsequent defenses. The implementation must make build-freezing policy replaceable later. Preserve deterministic seeds and snapshots for replay and recovery.

Each fighter chooses two potion slots, one tonic and one super tonic from the tournament courtesy catalog, independent of inventory ownership. Each potion slot grants four uses per battle; selecting the same potion twice grants eight. The tonic and super tonic each grant one use per battle. Replenish at the start of every battle. Fairy in the Bottle is unavailable. In the HUD and public build reveal show the selections and their per-battle allowances. An unavailable item referenced by a Gambit produces a flashing alert beside the Gambit selector, following existing Grind alert styling, and blocks voluntary lock-in. At timeout, invalid item lines remain in the frozen Gambit and act as ineligible lines during combat. The unattended default uses four Large HP Potions and four Large SP Potions, and a default Gambit to use them below 50% self HP or SP, then attack the nearest foe.

## Tournament Gambit

Add one dedicated tournament Gambit page per character, independent of active Grind selection and unusable as the active Grind page. For existing characters, migration copies each character's active Grind Gambit at migration time. New characters receive the same default content as the normal default Gambit. A selector is present even though only one tournament page exists in alpha, leaving room for multiple pages later. Changes after a participant has locked affect only later tournaments.

## Match and sudden death

Each match has one minute of roster presentation and betting, then one authoritative 5v5 battle, followed by a 10-second results presentation. Show frozen equipment, attributes, Mastery skills and courtesy loadouts before combat. Reuse the existing deterministic battle engine with a modular adapter; actors on both teams are player-character-style actors with individual Gambits. Simulation must use the server's immutable snapshot and seed; clients render events and never decide the result. Spectators share the same timeline, including on reconnect.

At five minutes, start sudden death. Every five seconds apply a sequence of individual pure-damage lightning strikes to all living units, alternating teams in zig-zag order. Damage starts at 100 and increases by 20 per strike (100, 120, 140, ...). Resolve strikes individually in alternating team order and check for victory after each strike, reducing simultaneous eliminations. If both teams are eliminated in the same tick during sudden death, begin extreme sudden death: resurrect and fully restore every combatant's HP, SP and cooldowns; restart combat with lightning active, preserving the escalating damage counter. A match winner advances or defends the title. The engine adapter must explicitly implement these rules rather than interpreting the existing PvE stalemate/loss as a tournament winner; early detected stalemates must remain pending until sudden death.

## Bets and prizes

The main backend handles all wager placement, balance checks, pools, odds and payouts. Any character with sufficient Soul Tokens can bet on either team, including participants in that fight. Accept bets during the one-minute window and close at the authoritative start boundary. Display both pools, estimated shifting odds and the player's wager before and during battle, then winner and settlement afterward.

Use a pari-mutuel pool with configurable rake, initially 2%. Deduct wagers atomically. Winners share the post-rake pool proportionally. If no one bets on the winning team, return all wagers; if only the winning side has bets, return its wagers. Cancelled matches refund all wagers. Accumulate collected rake for the tournament and divide it equally among the player characters among the five eventual champions; if all champions are BOTs, carry the prize forward to the next tournament. Settlement, refund and champion prize credit must be transactional, auditable and safe on retries; integer rounding must conserve the pool. No additional Soul Token income is added in this alpha.

## Reliability, information and testing

Persist lifecycle states, deadlines, roster, input snapshots, seeds, match events, result IDs, bets and settlement progress. A restart must recover without duplicating fights, charges, payouts or prizes. Use authoritative time and atomic state transitions to avoid closing bets while accepting another wager or locking two competing outcomes. Version tournament battle inputs/results; do not expose precomputed outcomes or future events to clients before their appropriate time. Shared infrastructure and service boundaries must not compromise character ownership or wallet authority.

Validate deterministic character-vs-character combat and all five Gambits, targeting and skills; clone normalization and gear snapshots; legal randomized Mastery; lock-in, deadline and invalid item behavior; BOT fill, weighted selection and defending champion; all wager and payout edge cases including concurrent placement, settlement retries and restart; sudden death, simultaneous KO and recovery; live/reconnecting spectators and notification delivery; and ensure real Grind inventory, gear and battle state are unaffected. Measure simulation time and worker resource consumption with representative 5v5 battles before deciding on additional deployment isolation.

## Alpha operational decisions

- Prorate rolled attribute guarantees above 490 proportionally and distribute integer remainders in stable attribute order. Negative rolled values do not create guaranteed points.
- Accept one wager per character per match. Round rake down and distribute payout remainders by largest fraction, then stable wager ID. A single-sided pool is refunded without rake.
- If a legacy character had no active Grind Gambit at migration, create an empty editable page. Unattended preparation uses the default tournament Gambit and courtesy potions. Preserve a saved page for online participants and changes saved during preparation.
- Show locked gear, Mastery and courtesy selections to allies during preparation. Public builds include the rolled attributes after preparation closes.
- After three failed simulation attempts, cancel the current match and refund wagers. Preserve any defending champion and carry the unawarded prize. The continuous loop also runs with BOT-only rosters.
