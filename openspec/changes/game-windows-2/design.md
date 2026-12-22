# Design

- `ProgressionStore` (root) keeps attribute and mastery drafts, mastery rows and the dots: a closed window is destroyed, so nothing it must remember can live in it. Another character clears the drafts.
- Each window is one entry in `GAME_WINDOW_DEFS` plus its content component; the layer does not know them.
- Quests and Professions reload one second after the last character change. Quests also watches the NPC panel, because accepting a quest does not change the character.
- With its window closed, mastery is read at most once a minute after battles, so its dot can be up to about a minute late.
- `characterLinkGuard` maps `/play/character?tab=X` to a window; no tab, `gambits` or an unknown one goes to `/play/gambits`.
