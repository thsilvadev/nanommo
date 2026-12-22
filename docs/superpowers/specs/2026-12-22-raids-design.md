# Raids: a weaker helper joins the main monster (design)

Approved by the user in conversation on 2026-12-22.

## Intent
Add dynamism to combat without breaking the game: now and then a second, clearly weaker monster that makes sense in the story joins the fight. It should cost more potions or push the player to flee, never turn a winnable fight into an impossible one. Offline characters cannot flee; players work out which maps are safe.

## Goals / non-goals
- Goals: raids in solo **and** party; 8 raids; one map each, on the stronger maps; at most 5% per main monster.
- Non-goals: new monsters or art; raids on every map; changing the per-member party roll (a full party meeting a raid in ~23% of fights is accepted).
- Anti-goal: any change to the result of a fight without a raid.

## The raids (`maps.json`, chance 5 each)
| Map | Main monster | Raider | Why |
|---|---|---|---|
| Menace Hills 3 | Dire Wolf (9) | Field Bat (2) | bats follow the pack for scraps |
| Wastelands 2 | Ridgebreaker (18) | Sand Scorpion (14) | its charge digs one up |
| Wastelands 2 | Bandit (25) | Dire Wolf (9) | tamed wolf |
| Kwaiouá Forest 7 | Kwaiouá Ranger (33) | Venom Viper (25) | the ranger's snake |
| Caetê 0 | Moonleaf Arcanist (41) | Giant Spider (22) | summoned |
| Caetê 1 | Aramaian Warden (55) | Kwaiouá Ranger (33) | defending the forest |
| Caetê 1 | Sacred Forest Guardian (50) | Rootbound Brute (29) | wakes the roots |
| Forest Ruins 3 | Broken Sentinel (68) | Arcane Wisp (45) | leaks from its rune core |

A raider listed here does not start spawning on that map by itself.

## Rules
- **Rewards:** XP and drops of both monsters on a win; both count for quests. The map's encounter sequence advances once, for the main monster.
- **Flee:** possible at any time, also after one monster died. One roll against every living monster aiming at the character; one lost roll and nobody gets away. A successful flee gives nothing, even for monsters already killed.
- **Gathering and traveling:** if a raider is with the main monster, the character must slip past every aggressive one of them, or fights both. (Party already works like this.)
- **Interface:** the enemy panel shows both monsters. The System feed says "A Dire Wolf joins the Bandit!" when the fight starts, solo and party.

## Approaches
- **A (chosen): teach the solo path about a second monster.** The raid is decided when the battle is queued, so offline works as usual; no migration. Cost: touches the shared solo reward and flee code, so fights without a raid need proof of being unchanged.
- **B: run a solo raid as a party of one.** Reuses party rewards and flee, but switches between two queueing systems in the middle of offline progress.

## Balance evidence
Throwaway simulation in the real engine (4 builds, level-appropriate gear, food, 24-60 seeds): with potions no deaths from full HP, even ~25% under level; worst case Broken Sentinel raid from 60% HP, mage wins 96-98%. Without potions the Guardian raid beats a greatsword user in 92% of fights and an archer in all. Not simulated: hours of chained fights, badly geared characters.

## Left to the builder
Seeds, log shape, how the panel is laid out.
