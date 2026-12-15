#!/usr/bin/env bash
# Starts the image as one of its parts the way Kubernetes runs it (read-only root, no
# capabilities, non-root) and checks that it answers its health check, passes the image's own
# HEALTHCHECK command and stops cleanly on SIGTERM. CI runs it for every part before publishing
# (Phase 38).
#   scripts/smoke-image.sh <server|admin|web|all> <image>
# `all` starts the image with no argument: every part behind one port, its own PostgreSQL in /data.
# `server` and `admin` get a throw-away PostgreSQL container (postgres:17) on a private network.
set -euo pipefail
role=${1:?usage: smoke-image.sh <server|admin|web|all> <image>}
image=${2:?usage: smoke-image.sh <server|admin|web|all> <image>}
name="smoke-$role-$$"
run=(docker run -d --name "$name" --read-only --tmpfs /tmp --cap-drop ALL
  --security-opt no-new-privileges -p 127.0.0.1::8080)
net="smoke-net-$$"; pg="smoke-pg-$$"
cleanup() {
  docker rm -f "$name" "$pg" >/dev/null 2>&1 || true
  docker network rm "$net" >/dev/null 2>&1 || true
}
trap cleanup EXIT
database() {
  docker network create "$net" >/dev/null
  docker run -d --name "$pg" --network "$net" -e POSTGRES_USER=heist \
    -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17 >/dev/null
  for _ in $(seq 1 60); do
    if docker exec "$pg" pg_isready -U heist -h 127.0.0.1 >/dev/null 2>&1; then break; fi
    sleep 1
  done
  run+=(--network "$net" -e "DATABASE_URL=postgres://heist@$pg:5432/heist")
}
case $role in
  server) database; run+=(-e NODE_ENV=development -e SANDBOX_PROCESSES=1 -e SANDBOX_SPARES=0) ;;
  admin) database; run+=(-e NODE_ENV=development) ;;
  web) ;;
  all) run+=(--tmpfs /data:uid=1000,gid=1000 -e SANDBOX_PROCESSES=1 -e SANDBOX_SPARES=0) ;;
  *) echo "unknown part $role (server, admin, web or all)" >&2; exit 2 ;;
esac
if [ "$role" = all ]; then "${run[@]}" "$image" >/dev/null; else "${run[@]}" "$image" "$role" >/dev/null; fi
url="http://127.0.0.1:$(docker port "$name" 8080/tcp | head -n1 | sed 's/.*://')"
for _ in $(seq 1 120); do
  if curl -sf "$url/health" >/dev/null; then break; fi
  if [ "$(docker inspect -f '{{.State.Running}}' "$name")" != true ]; then docker logs "$name"; exit 1; fi
  sleep 1
done
curl -sf "$url/health" >/dev/null || { docker logs "$name"; echo "$role: no answer on /health" >&2; exit 1; }
docker exec "$name" heist health || { echo "$role: the image's HEALTHCHECK command fails" >&2; exit 1; }
if [ "$role" = all ]; then
  # The page, the admin UI, the game server and the account service all on the one port.
  # (Each answer is read whole first: grep -q stops early, which pipefail would count as a failure.)
  page=$(curl -sf "$url/"); admin=$(curl -sf "$url/admin/settings"); me=$(curl -s "$url/api/auth/me")
  logs=$(docker logs "$name" 2>&1)
  grep -q '<title>SQL Heist City</title>' <<<"$page" || { echo "all: no game page at /" >&2; exit 1; }
  grep -q '/admin/assets/' <<<"$admin" || { echo "all: no admin UI at /admin" >&2; exit 1; }
  curl -sf "$url/lobby" >/dev/null || { echo "all: the game server does not answer /lobby" >&2; exit 1; }
  grep -q '"error"' <<<"$me" || { echo "all: the admin API does not answer" >&2; exit 1; }
  grep -qE 'First admin account|admin account comes from the image' <<<"$logs" || { echo "all: no first admin in the log" >&2; exit 1; }
fi
if [ "$role" = web ]; then
  # The game page, and its main script in the compressed copy the build made.
  page=$(curl -sf "$url/")
  grep -q '<title>SQL Heist City</title>' <<<"$page" || { echo "web: no game page at /" >&2; exit 1; }
  script=$(grep -o '/assets/[^"]*\.js' <<<"$page" | head -n1)
  coding=$(curl -sf -o /dev/null -H 'accept-encoding: br' -w '%header{content-encoding}' "$url$script")
  [ "$coding" = br ] || { echo "web: $script not sent compressed (got '$coding')" >&2; exit 1; }
fi
user=$(docker inspect -f '{{.Config.User}}' "$image")
[ "$user" = 1000:1000 ] || { echo "the image runs as '$user', not 1000:1000" >&2; exit 1; }
docker stop -t 25 "$name" >/dev/null
code=$(docker inspect -f '{{.State.ExitCode}}' "$name")
# Node exits 0 through its shutdown handler.
[ "$code" = 0 ] || { docker logs "$name" | tail -20; echo "$role exited $code on SIGTERM" >&2; exit 1; }
echo "$role: healthy, read-only, user $user, clean stop"
