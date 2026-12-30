# Iporá Beach 2, 3 and 4 rollout

`IporaBeachRenames1801950000000` changes the map ids saved in characters, parties, battles and kill counters. The new catalogue does not know `map_caete_6`, `map_caete_7` or `map_kwaioua_forest_7`, so the API refuses to start until the migration has run. **Pushing to `main` first leaves the game down until then.**

Do not execute this as part of a code review.

1. Warn the players and back up the database.
2. Get the new code on the server and build it, with every API/Bull consumer stopped:

   ```bash
   docker compose build backend
   docker compose stop backend
   ```

3. Check what is pending, then run the guarded runner. Expect `IporaBeachRenames1801950000000`, and any earlier migration still to be run:

   ```bash
   docker compose run --rm --no-deps --entrypoint node backend src/maintenance/show-migrations.js
   docker compose run --rm --no-deps \
     -e BATTLE_QUEUE_MAINTENANCE_ONLY=true \
     -e CONFIRM_QUEUE_CONSUMERS_STOPPED=1 \
     --entrypoint node backend src/maintenance/run-migrations.js
   ```

4. Start the API: `docker compose up -d backend`. Startup rebuilds the presence in Redis from the new ids.
5. Publish the matching frontend. Tabs that were open keep the old catalogue until they reload.

There is no way back but the backup: the migration is forward-only, and the old code does not know `map_ipora_beach_2` to `4`.

Check afterwards, expecting no rows:

```sql
SELECT id, "currentMapId" FROM characters WHERE "currentMapId" IN ('map_kwaioua_forest_7', 'map_caete_6', 'map_caete_7');
```
