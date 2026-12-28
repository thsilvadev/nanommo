# Spec Delta

## Purpose

Define how a player character stands, walks and carries its equipment while in town, and how capes and runes are drawn everywhere.

## ADDED Requirements

### Requirement: Players are at ease in town

A player character in a town scene MUST stand and walk in the city poses of its sex, upright and with open hands. NPCs and characters in battle MUST keep their own animations. When the animation file lacks the city clips, the character MUST fall back to the previous ones.

#### Scenario: Standing in town
- **WHEN** a player character stands still in a town
- **THEN** a man stands upright with his feet apart and a woman stands with one leg crossed in front of the other
- **AND** the head looks at the horizon

#### Scenario: Older animation file
- **WHEN** the browser still holds an animation file without the city clips
- **THEN** the character plays the previous standing and walking animations

### Requirement: Hand items are put away in town

In town, swords, greatswords, staffs, bows and shields MUST be on the back over the cape, and daggers, rods and runes at the waist on the side of the hand that wields them. They MUST stay there while standing, walking, sitting, dancing and breaking a vase. While the character sleeps they MUST be in the hand.

#### Scenario: Sword and shield
- **WHEN** a character with a sword, a shield and a cape is in town
- **THEN** the shield is on the back, the sword is between the shield and the cape, and its hilt is over the shoulder of the dominant hand

#### Scenario: Falling asleep and waking
- **WHEN** the character falls asleep
- **THEN** the item is in its hand
- **WHEN** the character wakes up
- **THEN** the item is put away again

#### Scenario: Changing gear in town
- **WHEN** a character standing in town equips another weapon
- **THEN** the new weapon appears put away, never in the hand

### Requirement: Clothes never poke through a cape

The back of any body piece MUST stay under any cape worn with it, in town, in battle and in portraits. Without a cape the piece MUST be drawn unchanged.

#### Scenario: Robe under a cape
- **WHEN** a character wears a magic robe and a cape
- **THEN** no part of the robe's back is visible through the cape

### Requirement: A rune floats over the open hand

In battle and in portraits with the item in hand, a rune MUST hover above the upturned palm of an outstretched arm without touching it. The arm MUST go back to the animation, without a jump, while the character casts, gathers, is stunned, strikes with that hand or dies.

#### Scenario: Guarding with a rune
- **WHEN** a character with a rune stands in combat guard
- **THEN** the arm is held out with the palm up and the rune bobs slowly over it

#### Scenario: Casting with a rune
- **WHEN** the character starts casting
- **THEN** the arm eases into the casting animation
