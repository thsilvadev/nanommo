## ADDED Requirements

### Requirement: An essence runs through its piece in its own colour
A visible piece that holds an essence SHALL show thin currents in that essence's colour climbing inside it, whatever the piece's tier, and SHALL keep its own paint between them. It SHALL have no outline because of the essence. The server SHALL send other players the colours only, never the essence's id.

#### Scenario: One essence
- **WHEN** a character wears a tier 3 armor with the Slime Essence
- **THEN** pink currents climb inside the armor

#### Scenario: Two essences
- **WHEN** a two-handed weapon holds two essences
- **THEN** both colours alternate along the weapon

### Requirement: The icon of an essenced piece shows its colours
The icon and the tooltip picture of a piece that holds an essence SHALL glow in that essence's colour; with two essences the two colours SHALL take turns.

#### Scenario: Two essences on a bow
- **WHEN** the bag shows a bow with a pink and a blue essence
- **THEN** its icon glows pink, then blue, then pink again

### Requirement: Every essence ships with an icon and a colour
Each essence SHALL define `essence.color` as `#rrggbb`, in the hue of its icon, bright enough to shine and different from every other essence.

#### Scenario: A new essence without a colour
- **WHEN** the API starts or the frontend is built with an essence that has no valid colour
- **THEN** it fails and names the essence

### Requirement: Refinement shines in the piece's own light
A piece at +10 or higher SHALL shine in the light of its model, never in a colour of its tier, and its paint SHALL stay visible. +10 SHALL reflect; +11 SHALL also have a thin outline; +12 SHALL have a wider outline, glow from within and throw sparks.

#### Scenario: From +10 to +12
- **WHEN** the golden shield goes from +10 to +12
- **THEN** it reflects at +10, gains a golden outline at +11, and a wider one with an ember and sparks at +12
- **AND** its gold and its emerald keep their colours

### Requirement: Stars twinkle on the pieces
Every piece at +12 SHALL have a star of its own, which shines each time on another tip of the piece. Pieces of tier 3 and up SHALL have a second one, and already at +11 a rare one.

#### Scenario: A tier 3 sword at +11
- **WHEN** a character carries a tier 3 sword at +11
- **THEN** now and then a star shines on it, each time in another place

### Requirement: Every model of gear ships with its light
Each model an item uses SHALL have its light in `gear-lights.ts`.

#### Scenario: A new model without a light
- **WHEN** the frontend is built with an item whose model has no light
- **THEN** the build fails and names the model

### Requirement: Items on the back hang clear of the cape
A weapon carried on the back SHALL leave room between itself and the cape, so that its outline shows on both sides.

#### Scenario: Royal Greatsword over a cape
- **WHEN** a character in town carries the Royal Greatsword with an essence over a cape
- **THEN** the outline shows along both edges of the blade
