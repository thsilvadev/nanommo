# Admin panel (PIX stage 2) — plan

Spec: `docs/superpowers/specs/2026-12-17-pix-donations-design.md` § "Stage 2 — in-game admin panel".
Request (2026-12-18): `/admin` for the GM only, fully secure; donations/pending + server health (everything available) + who is online right now.

## Global constraints

- Read-only. No migration. No new role: the open spec question "new role vs gm" is settled by the request: `role = 'gm'`.
- Every `/admin/*` endpoint: JWT, then the role read from the database on each request (`GmAccessService.isGm`), **404** to anyone else (the route looks nonexistent), one log line per access (`[admin] access granted|denied user <id> <path>`).
- `Cache-Control: no-store` on admin responses. No secrets in responses (only booleans "configured").
- The frontend never decides access: `/admin` is behind `authGuard`; a 404 from the API sends the user to `/play`.

## Task 1 — `AdminGuard` (API)

`apps/api/src/modules/admin/admin.guard.ts`: `CanActivate`; reads `req.user.userId`, `await gmAccess.isGm(userId)`; false → `throw new NotFoundException()` and log denied; true → log granted, set `Cache-Control: no-store`.
Test `apps/api/test/admin-guard.test.js`: non-GM → NotFoundException; missing user → NotFoundException; GM → true + no-store header; lookup throws/false → 404.

## Task 2 — `AdminService` (API)

`overview()` returns `AdminOverview` (shared type in `packages/shared/src/admin.ts`):
- `donations`: totals credited (today / last 30 days / all-time, cents + tokens + count, BRL day boundary America/Sao_Paulo), counts by status, `alerts` (credit_failed, refunded, rejected — last 50), `recent` (last 50 rows, with character name).
- `online`: members of Redis `players:online` joined to characters + users → name, level, map, email, lastSeen-ish (`updatedAt`), plus count.
- `health`: uptime, memory (rss/heap), node version, DB ping ms, Redis ping ms, Bull `battle-queue` job counts (waiting/active/delayed/failed/completed), overdue unresolved `battle_queue_entries` (endAt < now − 60 s), PIX configured booleans (access token, webhook secret, public API url), recent errors/warnings ring buffer (last 100 lines with `ERROR`/`WARN`).
Each section isolates its failures (`{ error: string }` instead of crashing the whole page).
Test `apps/api/test/admin-service.test.js` against the PIX test schema helper (`pix-db.js`) + fake redis/queue.

## Task 3 — recent-log ring buffer

`apps/api/src/logging/recent-log-buffer.ts`: taps stdout/stderr like `minute-log-files.ts`, keeps the last 100 lines containing ` ERROR ` / ` WARN ` (ANSI stripped). Installed in `main.ts` always.
Test `apps/api/test/recent-log-buffer.test.js`.

## Task 4 — controller + module

`AdminController` `@Controller('admin')`, `@UseGuards(AuthGuard('jwt'), AdminGuard)`, `@AllowWithoutAppearance()`, `GET /admin/overview`. `AdminModule` registered in `app.module.ts`.
Source-contract test: every handler in the controller sits under both guards.

## Task 5 — frontend `/admin`

`features/admin/admin.component.ts` (standalone, signals), route `admin` with `authGuard`. Calls `ApiService.getAdminOverview()`; 404 → `/play`. Sections: Online now, Donations (totals, status counts, alerts, recent), Health. Refresh button + 30 s auto-refresh. en/pt strings.

## Task 6 — docs

STATUS.md entry, spec status line, ENGINEERING_NOTES if a trap shows up.
