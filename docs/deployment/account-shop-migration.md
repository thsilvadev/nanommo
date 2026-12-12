# Account wallet and Cash Shop migration

Migration `1801100000000-AccountEntitlements` is forward-only. **Do not run it as part of development or without the normal production deployment and backup procedure.** Stop API and workers before schema changes. Deploy the schema and the matching server/client as a coordinated cutover: old code treats `characters.soul_tokens` as authoritative; new code uses `users.soul_tokens`. Do not run old writers after the migration. The old Character column is deliberately retained only for rollback investigation; it is no longer the wallet and must not be copied back over the account balance.

Before scheduling the migration, audit the target database read-only:

```sql
SELECT "userId", count(*) FROM characters GROUP BY "userId" HAVING count(*) > 1;
SELECT "characterId", "slotIndex", count(*) FROM gambit_pages GROUP BY "characterId", "slotIndex" HAVING count(*) > 1;
SELECT id, "userId", soul_tokens FROM characters WHERE soul_tokens < 0;
```

The migration deliberately stops before changing data when either of the first two checks finds rows. It does not guess which of multiple balances is authoritative and it does not delete duplicate authored Gambit pages. Export the affected account and all page IDs, titles, lines and active-page references; agree a reconciliation for each player, preserving every page and the correct balance, then assign pages to distinct entitled slots or archive the additional content securely and obtain an explicit decision if there are more pages than allowed. Re-run the checks before retrying. Investigate negative balances separately; do not silently clamp a player's balance. Existing accounts without a Character get zero ST and no new-account grant or pre-alpha emblem. New accounts after the migration receive the temporary 1,000 ST grant only on successful first Character creation.

The migration also installs `cancel_auto_invites_on_character_move`, which cancels pending automatic invitations and notifies both participants when a route starts, a deferred transition begins or the map changes. Do not drop this trigger while this version is running. Existing auto parties in towns are dissolved by the party worker at a safe boundary, without disabling AutoParty preferences.

After applying the migration during an authorized cutover, verify representative pre-existing balances against the backup, Character ownership and emblem grants; check the unique Gambit slot index; and verify that the party worker and outbox are healthy. Do not issue balance corrections without an audit trail.
