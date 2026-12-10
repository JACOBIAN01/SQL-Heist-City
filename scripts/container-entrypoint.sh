#!/bin/sh
# Entry point of the one SQL Heist City image (Phase 38): the first argument says which part of
# the game this container is. tini (PID 1) starts this script, which then becomes Node, so a
# SIGTERM reaches the service itself and it shuts down cleanly.
#   server   the game server: matches, class rooms, SQL grading
#   admin    the admin API and UI, and student sign-in
#   web      the game page's files
#   seed     import content/questions into the database, then exit
#   health   exit 0 if the service in this container answers /health (Docker's HEALTHCHECK)
# Every service listens on PORT (8080 unless set). Anything else runs as a command, e.g.
#   docker run --rm -e DATABASE_URL=… <image> node --import tsx admin/src/cli/createUser.ts --email …
set -e

role=${1:-}
[ $# -gt 0 ] && shift

case $role in
  server)
    export SERVICE_NAME="${SERVICE_NAME:-game}"
    exec node --import tsx server/src/main.ts "$@"
    ;;
  admin)
    export SERVICE_NAME="${SERVICE_NAME:-admin}"
    exec node --import tsx admin/src/main.ts "$@"
    ;;
  web)
    export SERVICE_NAME="${SERVICE_NAME:-web}"
    exec node --import tsx server/src/web/main.ts "$@"
    ;;
  seed)
    export SERVICE_NAME="${SERVICE_NAME:-seed}"
    exec node --import tsx admin/src/cli/seed.ts "$@"
    ;;
  health)
    exec node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
    ;;
  '')
    echo "usage: <server|admin|web|seed|health> [args…], or any command" >&2
    exit 64
    ;;
  *)
    exec "$role" "$@"
    ;;
esac
