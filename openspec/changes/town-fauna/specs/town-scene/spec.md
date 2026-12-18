# Spec Delta

## Purpose

Server-driven animals in Town scenes: every player sees the same animal in the same place, reacting only to online characters.

## ADDED Requirements

### Requirement: Server-driven town animals

A Town scene MAY declare animals (`fauna`). The server MUST decide every animal's movement and broadcast it as legs on the Town's socket room; clients MUST only draw them, posing each animal from its latest leg and the server clock. Each leg MUST carry a `rev` that grows with every new leg of that animal, and a client MUST ignore a leg older than the one it holds. A client joining a Town MUST receive every animal's current leg. The animals of a Town MUST only be decided while at least one character is online in it, by a single API instance at a time. Brains MUST be deterministic from their state and inputs (Mulberry32, never `Math.random()`). The catalogue validation MUST refuse duplicate animal ids, an unknown species, a home that is blocked or unreachable from the spawn, a pen inside the walkable square, a chicken without a pen and a followed item that is not in the item catalogue.

#### Scenario: Two players see the same animal
- **WHEN** two players are in Sierra at the same time
- **THEN** both see the chicken in the same place, doing the same thing

#### Scenario: Joining mid-leg
- **WHEN** a player enters the Outpost while the dog is halfway through a walk
- **THEN** the dog is drawn halfway through that walk, not at its home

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

### Requirement: Animals are not clickable

Clicking a Town animal MUST do nothing: it MUST NOT select, target or walk to it, and MUST NOT block a click on what is behind it.

#### Scenario: Clicking the chicken
- **WHEN** a player clicks the chicken
- **THEN** nothing is selected and no request is sent

### Requirement: Sierra's chicken

Sierra's chicken MUST flee any online character within 4 m, running 6–9 m along a clear line that takes it away from every character within 6 m. When it finds no such way, or has fled three times within 20 s, it MUST fly into its coop outside the walkable square, MUST ignore players while there, and MUST fly back to the walkable cell nearest the square's edge closest to the coop exactly 2 minutes after landing.

#### Scenario: Walking at the chicken
- **WHEN** a player walks up to the chicken
- **THEN** it runs away from them

#### Scenario: Cornered
- **WHEN** players keep cornering the chicken
- **THEN** it flies into the coop, stays there for 2 minutes and then flies back into the Town

### Requirement: The Outpost's dog

The Outpost's dog MUST follow the online character carrying the most `mat_meat`, staying about 1.5 m behind them and running when more than 6 m away. With nobody to follow it MUST potter around its home or lie down. It MAY bark, at most once every 20 s.

#### Scenario: Carrying meat
- **WHEN** an online character in the Outpost carries more `mat_meat` than anyone else online there
- **THEN** every player sees the dog following that character
