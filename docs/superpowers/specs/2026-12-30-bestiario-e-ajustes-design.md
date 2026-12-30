# Bestiary and the "Em andamento" round — design

Approved by the user on 2026-12-30 from the clickable sketches (Bestiary colour direction **B, "Covil"**).

## Intent
Sixteen board cards in one delivery: a Bestiary that remembers what a player fought, two arena rules, an equipment
desync, sounds, a level-up effect, denser windows, push choices by type, and Portuguese that is all Portuguese.

## Decisions
1. **Bestiary counter.** Its own row per character and monster (`bestiary_entries`, kills capped at 5). After the fifth
   kill nothing is written or asked: the server remembers finished pairs in memory. It never reads the battle history. The migration
   seeds it once from the finished battles that exist, because the history is trimmed from now on.
2. **Unlocks.** Fought: name, level. 1 kill: maps. 2: drops. 3: element, aggressiveness. 4: every stat (MSPD too) and
   skills. 5: presence and drop chances. The rest reads `????`.
3. **Who gets the kill.** Everybody in the party that won; the raid's second monster counts for itself. Monsters that
   got away count as seen only.
4. **One search field**, "Busque um monstro ou item…": monsters known by name, and monsters whose drops are unlocked
   by item, alphabetical, as the player types; a single result opens its page.
5. **Page** at `/play/bestiary` in the centre, side panels stay; `/bestiary` redirects there. Animated 3D monster.
6. **Lore**, two languages, for the 32 monsters; a quote when the monster speaks.
7. **Battle portrait tooltip** stays open and shows every stat, MSPD included.
8. **Battle history.** 30 per character, solo and party; older finished battles are deleted.
9. **Bodies** (players and monsters) keep their cell. A walker goes around; when no way is left it may step over them,
   so nobody is ever walled in. Servants that fall and monsters that get away leave nothing. Queued battles replay with their old rule.
10. **Reach at the start** follows the first legal line aimed at a foe, in priority order.
11. **Level up:** gold pillar, three rings and the new level on the portrait, in the arena and in town, for who is near.
12. **Everything translated**: items, monsters, maps, skills, statuses and the interface, without moving the layout.
13. **Inventory** up to 80 slots: 50/60/70/80 are 5/6/7/8 columns by 10; 55/65/75 are 5 columns, scrolling when the
    screen is short. Slots +5%. Food −50%, equipment slots 56 to 64 px.
14. **Windows** only over Play; they come back where they were.
15. **Push by type**, with two new ones: party invitation and friend request.
16. **Out:** the quest hint (the user moved it back to "A FAZER").

## Approaches weighed
- Counter in a `characters` JSON column: no new table, but it would travel in every character snapshot. Table chosen.
- Bodies that never let anyone pass: simplest, but three bodies seal a corner and the fight would run to its limit. Rejected.

## Notes for later
Seasons: new monsters come only with a season, like an expansion; a finished season Bestiary will give an emblem.
