# Baseline of the queue: the game before plan 1

Measured on 2026-12-23 at `6190f5db`, with no game change. Every later plan compares with this file.

## Hunting minutes to reach each level

`MEASURE_MAGIC_BASIC=1 node scripts/measure-progression.js --every-level` (about 30 seconds). The flag reproduces the magical
Staff and Rod basic attack of today's game; the script already uses the new physical rule without it. The script's own header lists
its assumptions: recommended map, gear of the level (T1, T2 from 18, T3 from 35), potions of the level (small, medium from 13,
large from 30), no travel or gathering.

| Level | dagger | sword | greatsword | bow | staff | rod | median (min) | median (h) |
|---|---|---|---|---|---|---|---|---|
| 2 | 0 | 0 | 0 | 1 | 1 | 1 | 1 | 0.0 |
| 3 | 1 | 1 | 1 | 1 | 1 | 2 | 1 | 0.0 |
| 4 | 2 | 2 | 2 | 2 | 3 | 3 | 2 | 0.0 |
| 5 | 4 | 4 | 3 | 5 | 6 | 6 | 5 | 0.1 |
| 6 | 23 | 24 | 17 | 20 | 12 | 27 | 22 | 0.4 |
| 7 | 49 | 54 | 36 | 35 | 19 | 60 | 43 | 0.7 |
| 8 | 89 | 96 | 65 | 63 | 30 | 104 | 77 | 1.3 |
| 9 | 110 | 122 | 82 | 88 | 40 | 151 | 99 | 1.6 |
| 10 | 144 | 162 | 108 | 128 | 56 | 220 | 136 | 2.3 |
| 11 | 297 | 232 | 166 | 442 | 86 | 372 | 265 | 4.4 |
| 12 | 444 | 310 | 223 | 553 | 120 | 507 | 377 | 6.3 |
| 13 | 541 | 401 | 278 | 640 | 158 | 640 | 471 | 7.8 |
| 14 | 619 | 516 | 348 | 726 | 184 | 758 | 568 | 9.5 |
| 15 | 687 | 610 | 402 | 812 | 204 | 851 | 649 | 10.8 |
| 16 | 756 | 715 | 457 | 908 | 223 | 947 | 736 | 12.3 |
| 17 | 822 | 806 | 514 | 991 | 243 | 1025 | 814 | 13.6 |
| 18 | 886 | 899 | 572 | 1079 | 263 | 1102 | 893 | 14.9 |
| 19 | 946 | 987 | 633 | 1145 | 282 | 1151 | 967 | 16.1 |
| 20 | 1009 | 1069 | 694 | 1219 | 300 | 1203 | 1039 | 17.3 |
| 21 | 1073 | 1155 | 753 | 1285 | 318 | 1252 | 1114 | 18.6 |
| 22 | 1119 | 1215 | 798 | 1376 | 333 | 1303 | 1167 | 19.4 |
| 23 | 1160 | 1270 | 843 | 1468 | 349 | 1348 | 1215 | 20.2 |
| 24 | 1205 | 1329 | 893 | 1563 | 364 | 1395 | 1267 | 21.1 |
| 25 | 1251 | 1389 | 940 | 1666 | 381 | 1444 | 1320 | 22.0 |
| 26 | 1293 | 1445 | 984 | 1746 | 404 | 1496 | 1369 | 22.8 |
| 27 | 1335 | 1502 | 1027 | 1827 | 427 | 1547 | 1419 | 23.6 |
| 28 | 1371 | 1560 | 1072 | 1914 | 450 | 1597 | 1466 | 24.4 |
| 29 | 1412 | 1621 | 1115 | 1988 | 473 | 1649 | 1517 | 25.3 |
| 30 | 1449 | 1682 | 1161 | 2092 | 497 | 1703 | 1566 | 26.1 |
| 31 | 1498 | 1761 | 1221 | 2157 | 518 | 1764 | 1630 | 27.2 |
| 32 | 1546 | 1834 | 1281 | 2225 | 537 | 1828 | 1687 | 28.1 |
| 33 | 1597 | 1916 | 1342 | 2297 | 555 | 1889 | 1743 | 29.1 |
| 34 | 1649 | 1995 | 1404 | 2366 | 576 | 1952 | 1801 | 30.0 |
| 35 | 1702 | 2076 | 1467 | 2433 | 596 | 2008 | 1855 | 30.9 |
| 36 | 1749 | 2153 | 1527 | 2490 | 613 | 2074 | 1912 | 31.9 |
| 37 | 1795 | 2232 | 1588 | 2550 | 631 | 2137 | 1966 | 32.8 |
| 38 | 1842 | 2305 | 1648 | 2607 | 649 | 2194 | 2018 | 33.6 |
| 39 | 1890 | 2391 | 1714 | 2673 | 668 | 2260 | 2075 | 34.6 |
| 40 | 1941 | 2471 | 1777 | 2732 | 688 | 2320 | 2131 | 35.5 |
| 41 | 2003 | 2566 | 1852 | 2806 | 712 | 2391 | 2197 | 36.6 |
| 42 | 2046 | 2645 | 1919 | 2857 | 789 | 2511 | 2279 | 38.0 |
| 43 | 2091 | 2724 | 1983 | 2914 | 861 | 2647 | 2369 | 39.5 |
| 44 | 2134 | 2802 | 2048 | 2970 | 947 | 2789 | 2462 | 41.0 |
| 45 | 2183 | 2889 | 2125 | 3029 | 1030 | 2948 | 2536 | 42.3 |
| 46 | 2244 | 2996 | 2212 | 3153 | 1071 | 3115 | 2620 | 43.7 |
| 47 | 2356 | 3158 | 2359 | 3352 | 1155 | 3407 | 2759 | 46.0 |
| 48 | 2502 | 3372 | 2564 | 3700 | 1271 | 3870 | 2968 | 49.5 |
| 49 | 2763 | 3805 | 2950 | 4253 | 1481 | 4651 | 3378 | 56.3 |
| 50 | 3166 | 4484 | 3541 | 5105 | 2107 | 5956 | 4013 | 66.9 |

## Tests that already fail

Every `apps/api/test/*.test.js`, `*.spec.js` and `scripts/validate-*.js`, each run alone with `node` after both builds:
216 pass, 58 fail. "No new failure" means: nothing outside this list fails, and what is
in it still fails at the same assertion. The integration tests need a database that was not running.

Named in plan 1 and already failing: `gambit-sp-below`, `defense-monster-casting-passive-logs`, `diet-auto-feed.spec`,
`mastery-skill-simulator`, `weapon-basic-range`, `validate-monster-catalog`, `validate-world-map`. Named in plan 1 and not
written yet: `legacy-gambit-conditions`, `early-progression-catalog`, `auto-feed-unlock`, `scorpion-poison`, `antidote-tonic`, `staff-rod-basic-attack`.

- `account-emblem-selection.test.js`: Error: connect ENOENT /tmp/.s.PGSQL.55439
- `account-expansions.test.js`: Error: connect ENOENT /tmp/.s.PGSQL.55439
- `account-intro-grant.test.js`: Error: connect ENOENT /tmp/.s.PGSQL.55439
- `account-lifecycle.integration.test.js`: Error: Refusing to touch non-disposable database
- `account-paid-rename.test.js`: Error: connect ENOENT /tmp/.s.PGSQL.55439
- `account-paid-stylist.test.js`: Error: connect ENOENT /tmp/.s.PGSQL.55439
- `account-purchase-drop-race.test.js`: Error: connect ENOENT /tmp/.s.PGSQL.55439
- `account-wallet-credit.test.js`: Error: connect ECONNREFUSED 127.0.0.1:5434
- `account-wallet-debit.test.js`: Error: connect ENOENT /tmp/.s.PGSQL.55439
- `account-wallet-migration.test.js`: Error: connect ENOENT /tmp/.s.PGSQL.55439
- `admin-service.test.js`: Error: connect ECONNREFUSED 127.0.0.1:5434
- `auto-party-towns.integration.test.js`: Error: Refusing non-disposable database
- `battle-distance-movement.test.js`: AssertionError [ERR_ASSERTION]: The expression evaluated to a falsy value:
- `battle-food-regen.spec.js`: ReferenceError: describe is not defined
- `caster-cooldown-movement.test.js`: AssertionError [ERR_ASSERTION]: fixture must exercise multiple casts and cooldown gaps
- `character-appearance-guard.test.js`: AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
- `character-appearance-service.test.js`: TypeError: Cannot read properties of undefined (reading 'getRepository')
- `defense-monster-casting-passive-logs.test.js`: AssertionError [ERR_ASSERTION]: Dire Wolf must resolve Enraged Strike
- `diet-auto-feed.spec.js`: ReferenceError: describe is not defined
- `diet-autofeed-streak-fixes.spec.js`: AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
- `direct-damage-variance.spec.js`: ReferenceError: describe is not defined
- `equipment-pending-full-inventory.test.js`: AssertionError [ERR_ASSERTION]: The input did not match the regular expression /Inventory is full/. Input:
- `gambit-sp-below.test.js`: AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
- `grind-monster-expansion-chat-journal.test.js`: TypeError: Cannot read properties of undefined (reading 'includes')
- `inventory-item-count-direct.test.js`: TypeError: ((intermediate value) ?? this.characterRepo).findOne is not a function
- `inventory-layout.spec.js`: ReferenceError: describe is not defined
- `inventory-obtained-emitters.test.js`: AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
- `map-leave-town-idempotency.test.js`: TypeError: this.characterRepo.findOne is not a function
- `map-presence-cleanup.test.js`: TypeError: queueRepo.createQueryBuilder is not a function
- `map-transition-and-counter-concurrency.test.js`: TypeError: this.characterRepo.findOne is not a function
- `map-transition-frontend-contract.test.js`: AssertionError [ERR_ASSERTION]: The expression evaluated to a falsy value:
- `mastery-progression-ranks.test.js`: AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
- `mastery-skill-simulator.test.js`: AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
- `mastery-snapshot-equipment-gates.test.js`: AssertionError [ERR_ASSERTION]: equipped learned Rune passive is included
- `npc-price-and-grant-regression.test.js`: "TypeError: Cannot read properties of undefined (reading 'getItemById')"
- `npc-town-additions.test.js`: AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
- `paje-piata-spitz-crafting-refinement.test.js`: TypeError: Cannot read properties of undefined (reading 'price')
- `party-bootstrap.integration.test.js`: Error: Refusing non-disposable database
- `party-concurrency.integration.test.js`: Error: Set PARTY_TEST_DATABASE=nanommo_party_test for disposable DB
- `party-deadline-race.integration.test.js`: Error: Disposable test DB required
- `party-outbox.integration.test.js`: Error: Disposable test DB required
- `party-reward-cutover.test.js`: AssertionError [ERR_ASSERTION]: new independent material roll is active at this seed
- `party-town-join.integration.test.js`: Error: Disposable nanommo_party_regression database required
- `pix-donation-service.test.js`: Error: connect ECONNREFUSED 127.0.0.1:5434
- `pix-payments-migration.test.js`: Error: connect ECONNREFUSED 127.0.0.1:5434
- `pix-settlement.test.js`: Error: connect ECONNREFUSED 127.0.0.1:5434
- `split-registration-character-creation.test.js`: FAILED: fetch failed
- `tournament-gambit-migration.test.js`: Error: connect ECONNREFUSED 127.0.0.1:5432
- `tournament-lifecycle.postgres.test.js`: AssertionError [ERR_ASSERTION]: Supply an isolated PostgreSQL socket and port
- `town-action-queue.integration.test.js`: Error: Set PARTY_TEST_DATABASE=nanommo_town_actions_test for the disposable database
- `town-canonical-map-unification.test.js`: AssertionError [ERR_ASSERTION]: backend catalog must contain exactly one Town entry
- `town-wander.test.js`: FAIL - golden poses: every town without decks keeps its poses (3 seeds x 20 times x awake/move/wake)
- `ui-image-preload.test.js`: AssertionError [ERR_ASSERTION]: /assets/ui/fleeing.svg exists
- `validate-monster-catalog.js`: AssertionError [ERR_ASSERTION]: map_green_grounds_0 mapLength matches type
- `validate-monster-hp-adjustment.js`: AssertionError [ERR_ASSERTION]: monster count cannot change in the HP-only adjustment
- `validate-party-catalog.js`: AssertionError [ERR_ASSERTION]: elixir: invalid ingredient
- `validate-world-map.js`: AssertionError [ERR_ASSERTION]: only explicitly assigned Grind maps have pools
- `weapon-basic-range.test.js`: AssertionError [ERR_ASSERTION]: all solo/group basic attack profiles must agree
