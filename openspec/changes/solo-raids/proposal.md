# Proposal: raids in solo and party combat

## Why
Raids existed only in party code and every chance was 0, so no player ever met one. Fights lack surprise.

## What changes
- Solo battles can hold a second, weaker monster, decided when the battle is queued.
- Eight raids are switched on, one map each, 5% per main monster.
- Rewards, quests, flee, pre-combat dodges, the enemy panel, Battle Logs and the System feed handle both monsters.

## Impact
- `packages/shared` solo adapter and mastery, API battle/map/party modules, `maps.json`, Grind panel and Battle Logs. No migration.
