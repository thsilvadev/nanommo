# Spec Delta

## Purpose

Server-driven animals in Town scenes: every player sees the same animal in the same place, reacting only to online characters.

## ADDED Requirements

### Requirement: Server-driven town animals

A Town scene MAY declare animals (`fauna`). The server MUST decide every animal's movement and broadcast it as legs on the Town's socket room; clients MUST only draw them, posing each animal from its latest leg and the server clock. Each leg MUST carry a `rev` that grows with every new leg of that animal, and a client MUST ignore a leg older than the one it holds. A client joining a Town MUST receive every animal's current leg, MUST keep a leg for the Town it is arriving in that reaches it before its roster does, and MUST ask for the Town's legs again (`town:faunaSync`) shortly after arriving and every 15 s while there, so a missed leg heals on its own. Clients MUST draw every animal 1.8× the size of its model. The animals of a Town MUST only be decided while at least one character is online in it, by a single API instance at a time. Brains MUST be deterministic from their state and inputs (Mulberry32, never `Math.random()`). The catalogue validation MUST refuse duplicate animal ids, an unknown species, a home that is blocked or unreachable from the spawn, a pen inside the walkable square, a chicken without a pen and a followed item that is not in the item catalogue.

#### Scenario: Two players see the same animal
- **WHEN** two players are in Sierra at the same time
- **THEN** both see the chicken in the same place, doing the same thing

#### Scenario: Joining mid-leg
- **WHEN** a player enters the Outpost while the dog is halfway through a walk
- **THEN** the dog is drawn halfway through that walk, not at its home

#### Scenario: Arriving while the animals wake up
- **WHEN** a player arrives in a Town that was empty, and the animals' first new legs go out before the player's roster arrives
- **THEN** the player still sees every animal moving, without reloading

#### Scenario: Nobody online
- **WHEN** no character is online in a Town
- **THEN** its animals take no new decisions and nothing is broadcast for it

### Requirement: Only online characters and carried items count

Fleeing, following and the choice of whom to follow MUST consider online characters only; offline and sleeping characters MUST be ignored. A follower MUST follow the online character carrying the most of its item in the inventory, never counting the warehouse, with ties going to the lowest character id. The server MUST publish only the followed character's id, never a quantity. The holder query MUST run at most once every 10 s per Town and item.

#### Scenario: Meat put away
- **WHEN** the character the Outpost's dog follows moves all its `mat_meat` into the warehouse
- **THEN** within about 10 s the dog stops following them

#### Scenario: Holder goes offline
- **WHEN** the character the dog follows goes offline
- **THEN** on its next decision the dog stops following them

### Requirement: Only the monkey and the chicken are clickable

Clicking a Town animal other than a monkey or a chicken MUST do nothing: it MUST NOT select, target or walk to it, and MUST NOT block a click on what is behind it. Clicking a monkey or a chicken MUST send `town:faunaClick` with its id and MUST NOT move the character. The server MUST accept a click only from an online character in the animal's Town, at most once per character every 1 s, and MUST answer ignored clicks silently. Clicks taken by any API instance MUST reach the Town's owner; two clicks before its next decision MUST produce one reaction.

#### Scenario: Clicking the dog
- **WHEN** a player clicks the Outpost's dog
- **THEN** nothing is selected and no request is sent

#### Scenario: Two players click the monkey at once
- **WHEN** two players click Aramaia's monkey within the same half second
- **THEN** every player sees it flee once

### Requirement: Sierra's chicken

Sierra's chicken MUST ignore players walking by. A click MUST make it dodge: squawk and run 1.5–2.5 m along a clear line away from the clicker (in place when there is none). The 10th dodge within 30 s MUST instead make it fly, unhurried (at most 3 m/s, 4–10 s), into its coop outside the walkable square; it MUST ignore clicks while flying and while in the coop, and MUST fly back (as slowly) to the walkable cell nearest the square's edge closest to the coop exactly 2 minutes after landing.

#### Scenario: Walking at the chicken
- **WHEN** a player walks up to the chicken
- **THEN** it keeps pecking

#### Scenario: Clicking the chicken
- **WHEN** a player clicks the chicken
- **THEN** every player sees it squawk and dodge away from them

#### Scenario: Ten dodges
- **WHEN** players make the chicken dodge 10 times within 30 s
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

