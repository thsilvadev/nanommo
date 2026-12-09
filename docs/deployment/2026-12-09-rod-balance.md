# Staff/Rod balance rollout

Do not execute this procedure as part of code review. Back up the database and audit pending migration history first.

1. Stop all API/Bull consumers, including party processors. Build the new shared/API artifacts.
2. Run the existing guarded migration command from `apps/api` with the normal stopped-consumer acknowledgements (`pnpm db:migrate`). Inspect migration history before approving the runner's required guards; do not baseline pending migrations.
3. `ResetRodMasteryRanks1800900000000` refunds only Rod allocations by clearing ranks/spent points. Its other statement removes only unstarted solo encounter chains using affected skills; it preserves started encounters and history. PostgreSQL migration tracking makes the respec one-time.
4. Run `pnpm reconcile:battle-queue` from `apps/api` in the maintenance-only environment required by that command. Existing recovery removes orphaned delayed jobs, resolves elapsed retained battles, and tops up eligible queues. It deliberately leaves Bull paused until normal startup revalidates state.
5. Restart the API normally and inspect the startup gate and reconciliation logs before enabling traffic. Publish the matching frontend catalogue/UI.

Shared encounters are inserted as `started` when the party encounter clock fires; there is no queue of future shared battle snapshots to rewrite. Preserve retained shared encounters and their frozen skill definitions. Subsequent party encounters call `buildCharacterSnapshot` with current mastery/catalogue data. The party clock seed and roster reservations must not be deleted or rerolled.

Expected user-visible effect: Rod mastery level and XP survive, all its earned points become available, and saved Rod Gambits show an unlearned-skill warning until the skills are learned again. Other mastery allocations survive. Old Light Wisp snapshots keep the old damage coefficients during replay. Migration failure leaves normal API startup blocked by the existing pending-migration gate.
