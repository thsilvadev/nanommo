# Game windows

## ADDED Requirements

### Requirement: The scene fills the centre of Play

On Play, the town, arena or world map SHALL fill the area between the side panels, with the selectors, the chat and the buttons over it. What the player follows SHALL be centred in the part above the chat. The side panels SHALL always be shown.

#### Scenario: Entering a town
- WHEN the player's character enters a town
- THEN the camera shows it in the middle of the area above the chat.

### Requirement: Draggable windows

A window SHALL open and close by its key and its button, move by its title bar, come to the front when pressed, keep its title bar reachable, and return in the same place and state after a page change or a reload. Keys SHALL do nothing while the player types, during an item drag, or while a blocking dialog is open.

#### Scenario: Typing in the chat
- WHEN the player types "bob" in the chat
- THEN the text is written and the inventory window does not change.

### Requirement: Inventory window

The inventory SHALL be a window on Play with every item action it had. A drag that starts on equipment, vendor stock or storage SHALL open it. A drop on the window outside a slot, on the chat or on the selectors SHALL do nothing.

#### Scenario: Unequip with the bag closed
- WHEN the bag is closed and the player drags a worn item to where the bag is
- THEN the bag opens and the item goes into it.

#### Scenario: Drop on the chat
- WHEN an item is dropped on the chat
- THEN it is neither moved nor offered for discard.

### Requirement: Stance while traveling

While a trip is on, only Traveling SHALL look selected, and the saved stance SHALL show again when it ends. Clicking Hunting or Gathering on a solo trip SHALL cancel the trip and start that stance.

#### Scenario: The saved stance is clicked
- WHEN a hunter who is traveling alone clicks Hunting
- THEN the trip ends and Hunting is selected.

### Requirement: Last mastery weapon

The Mastery tab SHALL open on the weapon type that character last selected in this browser, or on the first one when there is none.

#### Scenario: Another character
- WHEN a player selects Bow and then opens Mastery with another character
- THEN the other character's own last weapon is shown.
