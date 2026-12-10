#!/usr/bin/env bash
# Starts one built image the way Kubernetes runs it (read-only root, no capabilities, non-root)
# and checks that it answers its health check and stops cleanly on SIGTERM. CI runs it on every
# image before publishing (Phase 38).
#   scripts/smoke-image.sh <server|admin|client> <image>
set -euo pipefail
target=${1:?usage: smoke-image.sh <server|admin|client> <image>}
image=${2:?usage: smoke-image.sh <server|admin|client> <image>}
name="smoke-$target-$$"
run=(docker run -d --name "$name" --read-only --tmpfs /tmp --cap-drop ALL
  --security-opt no-new-privileges -p 127.0.0.1::"$( [ "$target" = admin ] && echo 8081 || echo 8080 )")
case $target in
  server) run+=(--tmpfs /data:uid=1000,gid=1000 -e NODE_ENV=development -e SANDBOX_PROCESSES=1 -e SANDBOX_SPARES=0); path=/health ;;
  admin) run+=(-e NODE_ENV=development -e DB_PATH=/tmp/smoke.db); path=/health ;;
  client) path=/healthz ;;
  *) echo "unknown target $target" >&2; exit 2 ;;
esac
trap 'docker rm -f "$name" >/dev/null 2>&1 || true' EXIT
"${run[@]}" "$image" >/dev/null
port=$(docker port "$name" | head -n1 | sed 's/.*://')
for _ in $(seq 1 60); do
  if curl -sf "http://127.0.0.1:$port$path" >/dev/null; then break; fi
  if [ "$(docker inspect -f '{{.State.Running}}' "$name")" != true ]; then docker logs "$name"; exit 1; fi
  sleep 1
done
curl -sf "http://127.0.0.1:$port$path" >/dev/null || { docker logs "$name"; echo "$target: no answer on $path" >&2; exit 1; }
user=$(docker inspect -f '{{.Config.User}}' "$image")
[ "$target" = client ] || [ "$user" = 1000:1000 ] || { echo "$target runs as '$user', not 1000:1000" >&2; exit 1; }
docker stop -t 25 "$name" >/dev/null
code=$(docker inspect -f '{{.State.ExitCode}}' "$name")
# nginx exits 0 on SIGQUIT/SIGTERM; Node must exit 0 through its shutdown handler.
[ "$code" = 0 ] || { docker logs "$name" | tail -20; echo "$target exited $code on SIGTERM" >&2; exit 1; }
echo "$target: healthy on $path, read-only, user ${user:-image default}, clean stop"
