## ADDED Requirements

### Requirement: Account wallet and introductory grant
Soul Tokens and expansion and emblem entitlements MUST belong to the account and survive Character deletion. Existing Character balances MUST migrate to their accounts. A newly created account MUST receive one 1,000 ST introductory grant only upon successful creation of its first Character; existing accounts without a Character receive no migration grant. This introductory grant is a temporary pre-alpha/alpha policy, not an income system.

#### Scenario: Character is recreated
- **WHEN** an account deletes its Character and creates another
- **THEN** its remaining ST, purchased capacities and owned emblems remain and the introductory grant is not repeated

### Requirement: Atomic account purchases
The Cash Shop MUST be available from the navigation at all locations. Purchases MUST validate and atomically charge the account and apply their benefit, immediately, including during combat. Repeating a request ID MUST NOT charge twice.

#### Scenario: Expansion and concurrent drop
- **WHEN** an inventory expansion and an item drop race
- **THEN** Character locking orders them, the item is processed against the capacity effective in that order, and no item is duplicated or lost by the purchase

#### Scenario: Expansion prices and caps
- **WHEN** the account purchases an inventory or warehouse expansion
- **THEN** it pays 5,000 ST for five slots, to a maximum of 75 inventory or 40 warehouse slots
- **WHEN** the account purchases a Gambit page
- **THEN** it pays 2,000 ST for one page, to a maximum of 25 pages including the three initial pages

#### Scenario: Invalid purchase
- **WHEN** the account lacks ST, the limit is reached, or the requested change is invalid or unchanged
- **THEN** no ST is charged and no benefit is applied

### Requirement: Character services
A valid, available and changed name MUST cost 25,000 ST; character creation's name and prohibited-language validation applies. A confirmed change to hairstyle and/or hair colour MUST cost 10,000 ST and MUST NOT change other appearance fields.

#### Scenario: Stylist confirms a change
- **WHEN** the player confirms valid hair choices
- **THEN** only hair and hair colour change, the account is charged once, and visible profiles refresh

### Requirement: Account emblems
Accounts with a Character at migration MUST own the Pre-Alpha Troop emblem and that Character MUST have it selected. Other accounts do not automatically obtain it. A Character MAY display one owned emblem or none.

#### Scenario: Emblem is selected
- **WHEN** a player selects an owned emblem
- **THEN** it appears beside their name in grind and town, and its localized origin is shown on hover in the Character Emblems tab and selected-player panel
