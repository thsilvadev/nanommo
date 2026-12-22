# Game windows and the bigger canvas (delivery 1)

## Why

Players say the game screen is small and that they want the game always on screen. On Play the scene shared the centre with an inventory column, the selectors and the chat.

## Scope

1. The canvas (town, arena, world map) fills the whole centre of Play. Gambit and stance selectors and the chat lie over it. The side panels do not change.
2. Map/town/arena button at the top right, with the bag button to its left; the activity gauge and "Players in map" below them.
3. A window layer in the play shell: draggable windows with a key and a button, remembered per browser.
4. The inventory is the first window (key B). Every drag, double click, Ctrl+click and menu action works as before.
5. While a trip is on, only Traveling looks selected; clicking Hunting or Gathering cancels a solo trip.
6. The Mastery tab remembers the last weapon type, per character.

## Non-goals

- Character tabs as windows (delivery 2) and Market as a window (later).
- Mobile, resizable windows, server changes. In a party a stance click still does not stop the trip.

Full design: `docs/superpowers/specs/2026-12-22-game-windows-design.md`.
