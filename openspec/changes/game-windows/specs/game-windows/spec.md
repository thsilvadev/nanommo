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

### Requirement: Clouds around the world map

The world map SHALL be draggable past each edge of its art, into clouds, far enough to bring any place clear of the selectors, the buttons and the chat. No bare background SHALL show.

#### Scenario: Caelum, in the corner
- WHEN the player drags the map to its top-left end
- THEN Caelum is right of and below the selectors, with clouds around it.

### Requirement: Stance and travel buttons

The stances SHALL be shown at full strength over any scenery, each with its name, the chosen one in gold. Travel SHALL stand apart from them, be blue during a trip, and open the world map when clicked; its tooltip SHALL begin by saying to click a region on the map.

#### Scenario: Travel in the arena
- WHEN the player clicks Travel in the arena or in town
- THEN the world map is shown.

### Requirement: Chat that closes

On Play, a button by its title SHALL close the chat down to its title, the number of messages that arrived since, and the message field, and give the room to the scene. Writing in the field SHALL open it. Enter outside any field, dialog or keyboard-focused button SHALL focus the field, and Escape SHALL leave it. The choice SHALL be remembered in the browser. The tournament chat does not change.

#### Scenario: Writing while closed
- WHEN the chat is closed and the player presses Enter and writes
- THEN the chat opens and keeps the text and the focus.
