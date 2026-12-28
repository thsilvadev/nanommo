## ADDED Requirements

### Requirement: An essence lights its piece in its own colour
A visible piece that holds an essence SHALL be outlined by one strong rim in that essence's colour, whatever the piece's tier, and its icon SHALL glow in the same colour. The server SHALL send other players the colours only, never the essence's id.

#### Scenario: One essence
- **WHEN** a character wears a tier 3 armor with the Slime Essence
- **THEN** the armor is outlined in the Slime Essence's pink

#### Scenario: Two essences
- **WHEN** a two-handed weapon holds two essences
- **THEN** each one lights one end of the weapon

### Requirement: Every essence ships with an icon and a colour
Each essence SHALL define `essence.color` as `#rrggbb`, in the hue of its icon, bright enough to shine and different from every other essence.

#### Scenario: A new essence without a colour
- **WHEN** the API starts or the frontend is built with an essence that has no valid colour
- **THEN** it fails and names the essence

### Requirement: The refinement shimmer has the colour of the tier
A piece at +10 or higher SHALL shimmer in the colour of its tier: cream, green, blue, purple, yellow and orange for tiers 1 to 6. +11 and +12 SHALL only be stronger.

#### Scenario: From +10 to +12
- **WHEN** a tier 4 piece goes from +10 to +12
- **THEN** it stays purple and shines more at each step

### Requirement: Items on the back hang clear of the cape
A weapon carried on the back SHALL leave room between itself and the cape, so that its outline shows on both sides.

#### Scenario: Royal Greatsword over a cape
- **WHEN** a character in town carries the Royal Greatsword with an essence over a cape
- **THEN** the outline shows along both edges of the blade
