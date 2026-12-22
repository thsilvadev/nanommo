# Design

The full design, with the approaches considered and the user's decisions, is `docs/superpowers/specs/2026-12-22-game-windows-design.md`.

In short: `GameWindowsStore` owns open/closed, position, front order and keys; `WindowLayerComponent` (in `PlayComponent`) draws the entries of `GAME_WINDOWS`. A window is positioned with `left`/`top` because its content opens `position: fixed` dialogs and CDK measures drop lists. A closed inventory stays mounted (`visibility: hidden`), so a drag from equipment, vendor or storage can open it and drop into it. The chat and the selectors are siblings of `.grind-map`, which is "the ground" for discards. Both 3D cameras shift the lens by half the chat's height; `AdaptiveResolution` lowers the 3D pixel ratio only where frames stay slow.
