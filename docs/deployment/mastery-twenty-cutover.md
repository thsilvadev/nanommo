# Cutover: mastery to level 20 and the new skill trees

Migration `MasteryTwentyReset1801800000000`. It converts every mastery's XP to the new curve (same level, same share of the way to the next one), gives every skill point back, sends a letter to the players who had points spent, deletes the fights that had not started and creates one index. It cannot be undone: the only way back is the backup of step 4.

**The game is offline from the push (step 2) until step 8.** The new API refuses to start while the migration is pending, so it restarts in a loop, and the deploy workflow still ends green.

**The frontend goes out with the same push.** Vercel publishes it by itself, so for those minutes players see the new site with no API behind it.

Run everything on the server, in `~/nanommo`, one block at a time. Go to the next step only if you saw what the step says.

> **The trap.** Once step 6 has worked, never start the old code on this database. The new level 10 is 8037 XP, and the old code reads 8037 XP as level 7. That includes `git reset` to an older commit and pushing a revert to `main`. To go back to the old code, restore the backup first ("Restoring the backup").

Until step 8 is done, nobody pushes anything else to `main`: every push starts the backend again.

## 1. Before the push

Write down the version that is running now, to be able to go back to it:

```bash
cd ~/nanommo
git rev-parse HEAD | tee ~/before-mastery-twenty.commit
```

You see one line of 40 letters and digits.

Check that the backup will be of the database the API uses:

```bash
grep -E '^(DB_HOST|DB_NAME|POSTGRES_DB)=' .env
```

You see `DB_HOST=db`, and the same name in `DB_NAME` and `POSTGRES_DB`. If not, stop: the commands below would back up another database.

Check the disk space:

```bash
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT pg_size_pretty(pg_database_size(current_database()))"' < /dev/null
df -h ~ "$(docker info -f '{{.DockerRootDir}}')"
```

You see the size of the database, then the free space (`Avail`) where the backup goes and where Docker keeps the database. As a rule of thumb, have twice the size of the database free, and never less than 5 GB (the new image also needs room). If there is less, `docker image prune` removes only leftover images of old builds. Never use `docker system prune --volumes`.

## 2. Push, and wait

Push (or merge the pull request) to `main` and wait for the "Deploy Backend" workflow to end on GitHub. Then, on the server:

```bash
git log -1 --oneline
docker compose ps
```

You see the commit you pushed, `nanommo-postgres` and `nanommo-redis` healthy, and `nanommo-backend` as `Restarting` (or up for a few seconds). That is expected.

If the workflow failed, or the commit is still the old one, stop: nothing changed in the database. Look at the workflow's output first.

## 3. Stop the backend

```bash
docker compose stop backend
docker compose ps
```

`nanommo-backend` is no longer in the list. `nanommo-postgres` and `nanommo-redis` stay up.

## 4. Back up, and check the backup

```bash
( set -o pipefail; umask 077
  docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' < /dev/null | gzip > ~/before-mastery-twenty.sql.gz \
    && echo "BACKUP OK" || echo "BACKUP FAILED" )
```

You see `BACKUP OK`. Then look at the file itself. A dump that failed still leaves a valid file of about 20 bytes, so do not skip this:

```bash
ls -lh ~/before-mastery-twenty.sql.gz
gunzip -t ~/before-mastery-twenty.sql.gz && echo "FILE OK"
gunzip -c ~/before-mastery-twenty.sql.gz | tail -n 8 | cut -c1-200
```

You see a size that makes sense for the database (megabytes, not bytes), `FILE OK`, and `-- PostgreSQL database dump complete` among the last lines.

If any of the three is missing, **do not go on**. Read the error, fix it and repeat this step. Never repeat it once step 6 has worked: it would write over the only copy of the old data.

The file holds players' e-mails and password hashes: keep it private. A copy outside the server is worth the minute it takes (from your computer: `scp idlelords:before-mastery-twenty.sql.gz .`).

## 5. See what will run

This only reads:

```bash
docker compose run --rm --no-deps --entrypoint node backend src/maintenance/show-migrations.js
```

The last line is `Pending (1): MasteryTwentyReset1801800000000`.

If the list has other names, step 6 runs those too, in order. Stop and find out what they do before going on.

## 6. Run the migration

```bash
docker compose run --rm --no-deps \
  -e BATTLE_QUEUE_MAINTENANCE_ONLY=true \
  -e CONFIRM_QUEUE_CONSUMERS_STOPPED=1 \
  --entrypoint node backend src/maintenance/run-migrations.js
```

You see `Applied 1 migration(s): MasteryTwentyReset1801800000000`. Expect from seconds to a few minutes; do not interrupt it.

If you run it again after it worked, it says `Database migration history is current; no migrations were required.` and changes nothing.

If you see `FAILED CLOSED`, or the connection dropped, go to "If the migration fails".

## 7. Check the result, before starting

This only reads:

```bash
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
SELECT
  (SELECT count(*) FROM weapon_proficiencies WHERE "spentSkillPoints" <> 0 OR "skillRanks" <> '{}') AS points_not_returned,
  (SELECT count(*) FROM weapon_proficiencies WHERE xp > 8037) AS xp_too_high,
  (SELECT count(*) FROM weapon_proficiencies WHERE level > 10) AS level_too_high,
  (SELECT count(*) FROM one_time_changes WHERE name = 'mastery_twenty_reset') AS marker;
SQL
```

You see exactly this:

```text
 points_not_returned | xp_too_high | level_too_high | marker
---------------------+-------------+----------------+--------
                   0 |           0 |              0 |      1
```

Any other number: do not start the backend. Restore the backup. These numbers only hold before step 8; after it, players spend points and earn XP again.

## 8. Start the backend

```bash
docker compose up -d backend
```

Wait half a minute, then:

```bash
docker compose logs --since=2m backend | grep -E 'Battle startup reconciliation|Application listening|Pending TypeORM'
docker compose ps
```

You see `Battle startup reconciliation complete in ...` and `Application listening`, and `nanommo-backend` is `Up` and stays up. The first start fills every player's fight queue again, so it can take longer than usual: repeat the block until both lines show.

If it says `Pending TypeORM migrations detected`, step 6 did not finish. If it says `Battle startup reconciliation failed`, read `docker compose logs --since=5m backend`. The migration is done in that case, so fix the cause and start again; do not go back to the old code.

Open the game, look at a mastery and at the mailbox in town. Keep the backup for a few weeks.

## If the migration fails

Keep the backend stopped and ask the database whether the migration was recorded:

```bash
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
SELECT
  (SELECT count(*) FROM migrations WHERE name = 'MasteryTwentyReset1801800000000') AS recorded,
  to_regclass('public.one_time_changes') AS marker_table;
SQL
```

**`recorded` is 1.** It worked and only the answer got lost. Go on from step 7. The trap applies.

**`recorded` is 0 and `marker_table` is empty.** The migration left nothing behind: it is all or nothing. Either try again or go back to the previous version, both below.

**Anything else** (`recorded` 0 with a `marker_table`): this should not happen. Do not start anything; restore the backup.

### Trying again

Fix the cause and repeat step 6.

- `No space left on device`: make room (step 1).
- `canceling statement due to lock timeout`: something else is still using the database. Close it (a backend still running, an open psql or database tool). This shows who:

```bash
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT pid, client_addr, application_name, state, left(query, 60) AS query FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()"' < /dev/null
```

An empty table (`0 rows`) means that nobody is left.

### Going back to the previous version

Only with `recorded` at 0, or after restoring the backup.

If step 5 listed other migrations, the ones that ran before the failure **stay applied**: each has its own transaction, and changing the code does not undo them. The old code was not written with them in mind. Unless you know that they are harmless to it, restore the backup first.

```bash
git reset --hard "$(cat ~/before-mastery-twenty.commit)"
docker compose up -d --build backend
```

Then check the log lines as in step 8. On Vercel, open the project's Deployments and roll back to the previous production deployment, because the new site does not match the old API. `main` still has the new code, so the next push publishes it again and brings you back to step 2.

## Restoring the backup

Everything that happened after step 4 is lost. Before step 8 that is nothing. After players came back it is their progress **and any PIX donation paid since**, which must then be credited by hand; prefer fixing the problem on top of the new version.

### R1. Stop the backend

```bash
cd ~/nanommo
docker compose stop backend
```

### R2. Check the file again

The next step deletes the database, so look first:

```bash
gunzip -t ~/before-mastery-twenty.sql.gz && echo "FILE OK"
gunzip -c ~/before-mastery-twenty.sql.gz | tail -n 8 | cut -c1-200
```

You see `FILE OK` and `-- PostgreSQL database dump complete`. If not, stop here.

### R3. Delete the database and create it empty

```bash
docker compose exec -T db sh -c 'dropdb --force -U "$POSTGRES_USER" "$POSTGRES_DB" && createdb -T template0 -U "$POSTGRES_USER" "$POSTGRES_DB" && echo "EMPTY DATABASE OK"' < /dev/null
```

You see `EMPTY DATABASE OK`.

### R4. Load the backup

```bash
( set -o pipefail
  gunzip -c ~/before-mastery-twenty.sql.gz \
    | docker compose exec -T db sh -c 'psql -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -1' > /dev/null \
    && echo "RESTORE OK" || echo "RESTORE FAILED" )
```

You see `RESTORE OK`. If it failed, read the error, repeat R3 and then R4.

### R5. Check that the database is the one from before

```bash
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
SELECT
  (SELECT count(*) FROM characters) AS characters,
  (SELECT count(*) FROM weapon_proficiencies) AS masteries,
  (SELECT count(*) FROM migrations WHERE name = 'MasteryTwentyReset1801800000000') AS recorded;
SQL
```

You see your players and masteries, and `recorded` is 0.

### R6. Choose the version

Either go back to the previous version ("Going back to the previous version", all of it) or run the migration again from step 5. The new version does not start on a restored database until the migration runs.

Redis is not restored and must not be erased: the startup removes the jobs of fights that no longer exist.

## Never

- `docker compose down -v`, `docker system prune --volumes`, `FLUSHALL` or `FLUSHDB`.
- Start the old code after the migration without restoring the backup.
- Delete the row in `one_time_changes`: it is what stops the XP from being converted a second time.
