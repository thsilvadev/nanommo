#!/usr/bin/env bash
# Snapshots the production database STRUCTURE (no player data) into
# apps/api/src/database/dev-schema.sql, the starting point of the local
# database built by `pnpm dev:local` (see docs/local-dev.md).
#
# Read-only on the server: pg_dump --schema-only, plus the rows of the
# `migrations` table so local migrations only apply what is newer.
#
# The SSH target comes from NANOMMO_SSH (default: the `idlelords` alias in ~/.ssh/config).
set -euo pipefail
target="${NANOMMO_SSH:-idlelords}"
cd "$(dirname "$0")/../.."
out="apps/api/src/database/dev-schema.sql"
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT

remote='cd ~/nanommo && docker compose exec -T db sh -c '"'"'
  pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --schema-only --no-owner --no-privileges &&
  pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --data-only --no-owner --no-privileges --table=public.migrations
'"'"

{
  echo "-- Production schema snapshot for local development."
  echo "-- Generated $(date -u +%Y-%m-%dT%H:%M:%SZ) by scripts/dev/fetch-prod-schema.sh"
  echo "-- Schema only, no player data (plus the migrations table rows)."
  echo
  ssh -o BatchMode=yes -o ConnectTimeout=15 "$target" "$remote"
} > "$tmp"

if ! grep -q 'CREATE TABLE public.users' "$tmp"; then
  echo "Schema dump looks wrong (no users table); keeping the previous $out." >&2
  exit 1
fi
mv "$tmp" "$out"
trap - EXIT
echo "Saved $out ($(grep -c '^CREATE TABLE' "$out") tables)."
