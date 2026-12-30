# Cutover: Iporá Beach 2, 3 and 4, and the renumbered forests

Migration `IporaBeachRenames1801950000000`. It changes the map ids saved in characters, parties, fights and kill counters. It is forward-only: the only way back is the backup of step 3.

**The game is offline from the push (step 1) until step 7.** The new API refuses to start while a migration is pending, so it restarts in a loop, and the deploy workflow still ends green. Nothing is changed in the database meanwhile. **Vercel publishes the frontend with the same push.**

> **The trap.** Once step 5 has worked, never start older code on this database, neither by `git reset` nor by pushing a revert: it does not know Iporá Beach 2 to 4, and it would read Kwaiouá Forest 3 to 6 and Caetê 5 as other places. Restore the backup first.

Run everything on the server, in `~/nanommo`, one block at a time. Go on only if you saw what the step says. Until step 7 is done, nobody pushes anything else to `main`.

## 1. Push, and wait

Before the push, write down the running version and check the database name and the disk space, as in step 1 of `mastery-twenty-cutover.md`:

```bash
cd ~/nanommo
git rev-parse HEAD | tee ~/before-ipora-beach.commit
```

Push (or merge the pull request) to `main` and wait for the "Deploy Backend" workflow to end. `git log -1 --oneline` shows the new commit, and `docker compose ps` shows `nanommo-backend` as `Restarting`. That is expected.

## 2. Stop the backend

```bash
docker compose stop backend
docker compose ps
```

`nanommo-backend` is gone from the list; `nanommo-postgres` and `nanommo-redis` stay up.

## 3. Back up, and check the backup

```bash
( set -o pipefail; umask 077
  docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' < /dev/null | gzip > ~/before-ipora-beach.sql.gz \
    && echo "BACKUP OK" || echo "BACKUP FAILED" )
ls -lh ~/before-ipora-beach.sql.gz
gunzip -t ~/before-ipora-beach.sql.gz && echo "FILE OK"
gunzip -c ~/before-ipora-beach.sql.gz | tail -n 8 | cut -c1-200
```

You see `BACKUP OK`, a size in megabytes, `FILE OK` and `-- PostgreSQL database dump complete`. If any is missing, do not go on. Never repeat this step once step 5 has worked: it would write over the only copy of the old data. The file holds players' data: keep it private.

## 4. See what will run

```bash
docker compose run --rm --no-deps --entrypoint node backend src/maintenance/show-migrations.js
```

The pending list has `IporaBeachRenames1801950000000` and `SocialGraph1802000000000` (new tables and columns for friends, blocks, chat items and group requests, shipped in the same round; it changes no existing data). If it has other names, step 5 runs those too: find out what they do before going on.

## 5. Run the migration

```bash
docker compose run --rm --no-deps \
  -e BATTLE_QUEUE_MAINTENANCE_ONLY=true \
  -e CONFIRM_QUEUE_CONSUMERS_STOPPED=1 \
  --entrypoint node backend src/maintenance/run-migrations.js
```

You see both names as applied. The first one rewrites the fights that name these maps, so it can take from seconds to a few minutes. Do not interrupt it. If you see `FAILED CLOSED`, the migration that failed kept nothing: read the error, with the backend still stopped.

## 6. Check, before starting

```bash
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
SELECT
  (SELECT count(*) FROM migrations WHERE name = 'IporaBeachRenames1801950000000') AS recorded,
  (SELECT count(*) FROM characters WHERE "currentMapId" IN ('map_kwaioua_forest_7', 'map_caete_6', 'map_caete_7') OR "currentMapId" LIKE '@%') AS lost,
  (SELECT count(*) FROM pg_trigger WHERE tgname = 'character_map_arrival' AND tgenabled = 'O') AS trigger_on;
SQL
```

You see `1`, `0` and `1`. Any other number: do not start the backend.

## 7. Start the backend

```bash
docker compose up -d backend
```

Wait half a minute, then:

```bash
docker compose logs --since=2m backend | grep -E 'Battle startup reconciliation|Application listening|Pending TypeORM'
docker compose ps
```

You see `Battle startup reconciliation complete in ...` and `Application listening`, and `nanommo-backend` stays `Up`. Tabs that were open keep the old map names until they reload.

To restore the backup, follow "Restoring the backup" in `mastery-twenty-cutover.md` with `before-ipora-beach.sql.gz` and `before-ipora-beach.commit`.
