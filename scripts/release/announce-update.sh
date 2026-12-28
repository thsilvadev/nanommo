#!/usr/bin/env bash
# Deploy step, on the server, after the new image is built and before the API is replaced: warns everyone online with
# the yellow system message (`server.update`, same as the GM command /server-update) and waits for the shutdown time.
# Goes through Redis, so it works whatever API version is running. Never fails the deploy.
# Usage: announce-update.sh [minutesToShutdown=1] [minutesToReturn=10]
set -uo pipefail
minutes="${1:-1}"
back="${2:-10}"
container=nanommo-backend

running="$(docker inspect -f '{{if and .State.Running (not .State.Restarting)}}{{.Image}}{{end}}' "$container" 2>/dev/null)"
if [ -z "$running" ]; then echo 'Update warning skipped: the API is not running.'; exit 0; fi
built="$(docker image inspect -f '{{.Id}}' "$(docker inspect -f '{{.Config.Image}}' "$container")" 2>/dev/null)"
if [ "$running" = "$built" ]; then echo 'Update warning skipped: the API did not change.'; exit 0; fi

redis() { docker compose exec -T redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" exec redis-cli "$@"' sh "$@"; }
unit() { if [ "$1" = 1 ]; then echo "$1 minuto"; else echo "$1 minutos"; fi; }

# `message` is what a page opened before this update shows; newer ones localize from `key`.
row="$(printf '{"id":"server:update:%s","channel":"journal","type":"server_announce","key":"server.update","params":{"minutes":%d,"returnMinutes":%d},"message":"Atualização a caminho: o servidor será desligado em %s e deve voltar em até %s. Agradecemos a paciência!","sentAt":"%s"}' \
  "$(date +%s)" "$minutes" "$back" "$(unit "$minutes")" "$(unit "$back")" "$(date -u +%Y-%m-%dT%H:%M:%S.000Z)")"

heard="$(printf '%s' "$row" | redis -x PUBLISH gateway:chat:global | tr -d '\r')"
if ! [[ "$heard" =~ ^[1-9][0-9]*$ ]]; then echo 'Update warning not sent; the deploy goes on without waiting.'; exit 0; fi
# Kept with the other announcements, for whoever opens the chat meanwhile.
{ printf '%s' "$row" | redis -x LPUSH chat:server-announces && redis LTRIM chat:server-announces 0 39 </dev/null; } >/dev/null || true
echo "Update warning sent; waiting $minutes min."
sleep "$((minutes * 60))"
