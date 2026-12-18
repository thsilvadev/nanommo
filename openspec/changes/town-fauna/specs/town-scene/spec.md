# Spec Delta

## Purpose

Server-driven animals in Town scenes: every player sees the same animal in the same place, reacting only to online characters.

## ADDED Requirements

### Requirement: Server-driven town animals

A Town scene MAY declare animals (`fauna`). The server MUST decide every animal's movement and broadcast it as legs on the Town's socket room; clients MUST only draw them, posing each animal from its latest leg and the server clock. Each leg MUST carry a `rev` that grows with every new leg of that animal, and a client MUST ignore a leg older than the one it holds. A client joining a Town MUST receive every animal's current leg, an animal that has not decided anything yet included (standing at home); it MUST keep legs for the Town it is arriving in that reach it before its roster does, and MUST ask for the Town's legs again (`town:faunaSync`) shortly after arriving and every 15 s while there. While a Town is decided, its owner MUST also broadcast every animal's current leg at least once a second (`town:fauna:snapshot`), so a missed leg heals within a second. An animal MUST never stop deciding: a decision that finds nothing to do MUST retry with a new random draw, never the same one. Clients MUST draw every animal 1.8× the size of its model. The animals of a Town MUST only be decided while at least one character is online in it, by a single API instance at a time. Brains MUST be deterministic from their state and inputs (Mulberry32, never `Math.random()`). The catalogue validation MUST refuse duplicate animal ids, an unknown species, a home that is blocked or unreachable from the spawn, a pen inside the walkable square, a chicken without a pen and a followed item that is not in the item catalogue.

#### Scenario: Two players see the same animal
- **WHEN** two players are in Sierra at the same time
- **THEN** both see the chicken in the same place, doing the same thing

#### Scenario: Joining mid-leg
- **WHEN** a player enters the Outpost while the dog is halfway through a walk
- **THEN** the dog is drawn halfway through that walk, not at its home

#### Scenario: Arriving while the animals wake up
- **WHEN** a player arrives in a Town that was empty, and the animals' first new legs go out before the player's roster arrives
- **THEN** the player still sees every animal moving, without reloading

#### Scenario: A lost leg
- **WHEN** a player's client misses one of the chicken's new legs
- **THEN** within a second it draws the chicken where every other player sees it

#### Scenario: Two hours of life
- **WHEN** any Town animal is simulated for two hours, alone or with a player standing near its home
- **THEN** it never goes more than 75 s without a new leg

#### Scenario: Nobody online
- **WHEN** no character is online in a Town
- **THEN** its animals take no new decisions and nothing is broadcast for it

### Requirement: Every socket of a character is in its map's room

When a character's map changes (a Town arrival included), every socket of that character (each open tab) MUST leave any other map room, join the new map's room and receive that map's population (`map:presence`), so the "Players in map" counter and the Town's realtime deltas (players, animals, events) reach it without a reload. A roster sync (`town:syncRoster`) MUST put the socket in its map's room before reading the snapshot, so every delta after the snapshot reaches it.

#### Scenario: Arriving in a Town
- **WHEN** a player teleports from the Outpost to Sierra
- **THEN** their "Players in map" counter shows Sierra's population and they see the chicken move, without reloading

#### Scenario: Two tabs
- **WHEN** a player has the game open in two tabs and travels to another Town
- **THEN** both tabs follow the new Town's players and animals

### Requirement: Only online characters and carried items count

Fleeing, following and the choice of whom to follow MUST consider online characters only; offline and sleeping characters MUST be ignored. A follower MUST follow the online character carrying the most of its item in the inventory, never counting the warehouse, with ties going to the lowest character id. The server MUST publish only the followed character's id, never a quantity. The holder query MUST run at most once every 10 s per Town and item.

#### Scenario: Meat put away
- **WHEN** the character the Outpost's dog follows moves all its `mat_meat` into the warehouse
- **THEN** within about 10 s the dog stops following them

#### Scenario: Holder goes offline
- **WHEN** the character the dog follows goes offline
- **THEN** on its next decision the dog stops following them

### Requirement: Only the monkey is clickable

Clicking a Town animal other than a monkey MUST do nothing: it MUST NOT select, target or walk to it, and MUST NOT block a click on what is behind it. Clicking a monkey MUST send `town:faunaClick` with its id and MUST NOT move the character. The server MUST accept a click only from an online character in the animal's Town, at most once per character every 1 s, MUST ignore a click on any other animal, and MUST answer ignored clicks silently. Clicks taken by any API instance MUST reach the Town's owner; two clicks before its next decision MUST produce one reaction.

#### Scenario: Clicking the dog or the chicken
- **WHEN** a player clicks the Outpost's dog or Sierra's chicken
- **THEN** nothing is selected and no request is sent

#### Scenario: Two players click the monkey at once
- **WHEN** two players click Aramaia's monkey within the same half second
- **THEN** every player sees it flee once

### Requirement: Sierra's chicken

Sierra's chicken MUST peck around its home. An online, awake character within 4 m MUST push it away: a squawk and a 6–9 m run along a clear line away from everyone near (a hop in place when cornered). It MUST NOT react to clicks. The 10th push within 30 s MUST instead make it fly, unhurried (at most 3 m/s, 4–10 s), into its coop outside the walkable square; it MUST ignore players while flying and while in the coop, and MUST fly back (as slowly) to the walkable cell nearest the square's edge closest to the coop exactly 2 minutes after landing.

#### Scenario: Walking at the chicken
- **WHEN** a player walks up to the chicken
- **THEN** every player sees it squawk and run away from them

#### Scenario: Clicking the chicken
- **WHEN** a player clicks the chicken
- **THEN** nothing happens

#### Scenario: Ten pushes
- **WHEN** players push the chicken 10 times within 30 s
- **THEN** it flies into the coop, stays there for 2 minutes and then flies back into the Town

### Requirement: The Outpost's dog

The Outpost's dog MUST follow the online character carrying the most `mat_meat`, staying about 1.5 m behind them and running when more than 6 m away. With nobody to follow it MUST potter around its home or lie down. It MAY bark, at most once every 20 s.

#### Scenario: Carrying meat
- **WHEN** an online character in the Outpost carries more `mat_meat` than anyone else online there
- **THEN** every player sees the dog following that character

### Requirement: Caelum's cat

Caelum's cat MUST wander around the fountain plaza. When an online character in Caelum carries the most `mat_milk`, each of the cat's decisions MAY start following them (60% chance) for 30-90 s; after a follow it MUST ignore them for only 15-30 s, and with a carrier around it MUST NOT nap for long. When the carrier no longer holds the most milk or goes offline, it MUST stop following on its next decision. It MAY meow, at most once every 20 s.

#### Scenario: Carrying milk
- **WHEN** a player carries milk in Caelum for a few minutes
- **THEN** every player sees the cat follow them most of the time, losing interest only briefly

### Requirement: Kwaiouá's macaw pair

Kwaiouá's macaws MUST be drawn as two birds sharing one server leg. They MUST perch on tree crowns for 8-25 s and fly together to another crown, screaming on take-off now and then. They MUST never leave the Town: a pair stored as hidden or leaving MUST fly back in from beyond the square on its next decision.

#### Scenario: Always there
- **WHEN** a player arrives in Kwaiouá at any time
- **THEN** they see the pair on a crown or flying between crowns

### Requirement: Aramaia's monkey

Aramaia's monkey MUST roam and, on its own, climb columns (climbing outside the column and its cap) and sit on top, hide up a column for 3-8 s, ride a unicycle around the Town at 4 m/s, and follow a random online player for 20-40 s, re-aiming at their current position each decision and poking them within 1.2 m. A click while it is on the ground MUST make it scream, run to the nearest column and climb it, at most once every 5 s; a click while it is on or climbing a column MUST change nothing.

#### Scenario: Clicking the monkey
- **WHEN** a player clicks the monkey while it walks on the ground
- **THEN** every player hears it scream and sees it run to a column and climb it

