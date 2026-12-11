# Cash Shop, account entitlements, emblems and town polish

## Intent and scope

Make the Cash Shop available from the navigation bar everywhere, introduce account-owned Soul Tokens, permanent expansions and emblems, and address the requested town, AutoParty and crafting usability issues. UI and errors support Portuguese and English. Work stays isolated from develop; no merge, deployment or migration execution is authorized by this design.

## Approaches

- **Chosen: immediate application.** Atomically debit the account and apply each entitlement; capacity consumers read the authoritative limits under the existing locking discipline. Audit and test item operations and concurrent combat. This gives purchases immediate effect and requires broad capacity-path verification.
- **Deferred activation in town.** Record purchases immediately and apply them on reaching town. This adds pending states and still requires auditing capacity consumers. Consider it only if an immediate implementation cannot be made safe; discuss any change with the user.

## Account ownership and migration

Move Soul Token ownership from Character to User/account. Preserve existing character balances when migrating their account. Successful creation of the first character of a newly created account awards a single 1,000 ST introductory grant in the pre-alpha/alpha period; persist a durable marker and grant atomically so recreating a character cannot grant again. Existing accounts without characters receive no automatic migration grant. Make this introductory grant explicit and separable from permanent economy rules. No ST income or purchase/payment provider is included.

Account entitlements survive character deletion: inventory expansion, warehouse expansion, unlocked gambit page capacity, and owned emblems. The currently selected emblem may be stored with the character, but ownership must remain on the account; deleting a character must not remove eligibility. Preserve the existing Oracle respec price and behavior using the account balance. Update projections and realtime refresh to avoid stale balances and capacity displays.

Migration must be forward-only and preserve existing data, with a documented deterministic rule for any unexpected multiple characters per account; avoid granting duplicate balances. Do not run migrations against a live database.

## Shop and purchases

Add a prominent, tasteful, subtly animated navbar entry available on every map, with appropriate reduced-motion behavior. Show account balance, prices, current limits, maximums, confirmations and clear insufficient-balance or limit feedback.

- Inventory: +5 slots for 5,000 ST per purchase, up to +25 (50 → 75).
- Warehouse: +5 slots for 5,000 ST per purchase, up to +25 (15 → 40).
- Gambit: +1 page for 2,000 ST per purchase, up to +22 (3 → 25). Entitlement survives character deletion; preserve and allow creation of entitled pages without free bypasses, including existing API and party mutation paths.
- Name change: 25,000 ST, only after a valid, actually different, available name is saved. Reuse creation validation and chat language filter. Preserve references by character ID and refresh visible projections.
- Stylist: 10,000 ST for a confirmed actual change of hair and/or hair color, using existing appearance options and creator preview. Hide and disable height and other body/appearance controls, and enforce that restriction on the server.

The server owns prices, limits and validations. Debit and entitlement/change must commit together; serialize concurrent purchases and coordinate locking with the existing character-first battle/inventory paths to avoid deadlocks, duplicated spending or items, lost updates, and bypasses. Audit every fixed-capacity path, including solo and party rewards, inventory operations, storage, mail, quests, crafting, equipment and UI. Verify races and retries. Keep existing item stacking and overflow behavior. No-op, invalid, insufficient-funds and limit-reached requests do not charge.

## Emblems

Introduce extensible account-owned emblem entitlements and a Character > Emblems tab. A character can select one owned emblem or select none (🛇); selection is persisted and propagated to visible name displays. Grant the pre-alpha emblem to accounts of current characters in the migration and equip it for those characters; do not automatically grant it to accounts created later. Create a compact original medallion icon featuring `< α`, legible at nameplate size. Localize its name as “Tropa do Pré-Alpha” / “Pre-Alpha Troop” and its origin as “Pré-Alpha do Idle Lords” / “Idle Lords Pre-Alpha”. Show the emblem to the left of names in grind and town and in the selected town character’s right-side panel; hovering over it in that panel or the Emblems tab shows its origin. Refresh town roster and relevant grind projections after selection changes.

## Town, AutoParty and craft

- Increase the pause after the character reaches a manually selected destination from 10 to 30 seconds before wandering resumes, preserving existing movement and pose semantics.
- AutoParty remains opted in but is suspended in towns. Never form or accept automatic parties/invites while there or while the player is transitioning; automatically resume eligibility on a settled grind map. Cancel or invalidate stale automatic invitations at boundaries and verify state at match and acceptance. When someone leaves the map, remove that member and keep the remaining members together, including when the departing member is the leader. The current leader departure path dissolves the auto party and must be corrected. Manual parties are unchanged.
- In each existing crafting modal, keep the active progress area visible while the recipe list alone scrolls, with minimal layout changes and usable small-screen behavior.

## Validation and delivery

Cover wallet migration and account lifecycle, one-time introductory grants, existing balances and Oracle, simultaneous purchases and failure rollback, capacities across item-producing paths and combat/drop concurrency, authorized gambit page limits, name uniqueness and filtering, stylist field restrictions, emblem ownership/selection/propagation, town pause, AutoParty transitions and craft scrolling. Run appropriate project builds, focused tests and OpenSpec validation; inspect affected UI and record validation in STATUS and architecture/spec notes. Document migration and operational constraints. Finish on the isolated branch ready for review and merge into the original develop only after explicit user instruction.
