#!/usr/bin/env bash
# Puts the latest main live, from your own computer:
#   npm run release
# Waits for CI to finish building it, asks once, then runs deploy.sh on the cluster's machine over
# SSH (which asks for your password unless you use a key). Nothing is stored and nothing extra runs
# on the cluster. Needs the GitHub CLI signed in (`gh auth status`).
# Environment (the defaults are the live site):
#   RELEASE_SSH   where to connect (default nst-cluster, a Host in ~/.ssh/config)
#   RELEASE_DIR   the clone on that machine, from its home folder (default SQL-Heist-City)
#   SITE_HOST, ADMIN_HOST   the hosts; RUNNER=1 also deploys the code runner (default 0)
set -euo pipefail

ssh_host=${RELEASE_SSH:-nst-cluster}
dir=${RELEASE_DIR:-SQL-Heist-City}
site=${SITE_HOST:-heist.nstsdc.org}
admin=${ADMIN_HOST:-heist-admin.nstsdc.org}
runner=${RUNNER:-0}
# These go into a command line on the other machine.
for v in "$dir" "$site" "$admin" "$runner"; do
  [[ $v =~ ^[A-Za-z0-9][A-Za-z0-9._/-]*$ ]] || { echo "bad value: $v" >&2; exit 2; }
done

cd "$(dirname "$0")/../.."
git fetch -q origin main
sha=$(git rev-parse FETCH_HEAD)
echo "Latest main: $(git log -1 --format='%h %s' "$sha")"

# --- the build: deploys use the image CI publishes for this commit ------------------------------
ci() { gh run list --workflow ci.yml --event push --branch main --commit "$sha" --limit 1 --json "$1" --jq ".[0].$1 // empty"; }
run=$(ci databaseId)
[ -n "$run" ] || { echo "CI has not started for this commit yet: try again in a minute" >&2; exit 1; }
if [ "$(ci status)" != completed ]; then
  echo "Waiting for CI to finish (about 20 minutes from its start; Ctrl-C is safe)"
  gh run watch "$run" --interval 15 > /dev/null || true
fi
conclusion=$(ci conclusion)
if [ "$conclusion" != success ]; then
  echo "CI did not pass (${conclusion:-still running}), nothing was deployed: $(ci url)" >&2
  exit 1
fi

# --- ask, then deploy --------------------------------------------------------------------------
echo "CI passed. Players are disconnected for a few seconds when the game server changes version."
read -r -p "Deploy to https://$site now? [y/N] " answer
[[ $answer =~ ^[Yy]$ ]] || { echo "Nothing was deployed."; exit 0; }

# The clone moves to exactly this commit, so its manifests match the image. A clone with local
# changes in the way stops here. The shell is interactive so kubectl is set up as when you log in.
remote="cd ~/$dir && git fetch -q origin main && git checkout -q --detach $sha"
remote="$remote && RUNNER=$runner SITE_HOST=$site ADMIN_HOST=$admin deploy/k8s/deploy.sh production sha-$sha"
if ! ssh -t "$ssh_host" "bash -lic '$remote'"; then
  echo "The deploy did not finish: read the messages above." >&2
  exit 1
fi

# --- look at it from outside -------------------------------------------------------------------
check() {
  if curl -fsS --max-time 15 --retry 5 --retry-delay 3 --retry-all-errors "$1" 2> /dev/null | grep -q "$2"; then
    echo "  ok      $1"
  else
    echo "  FAILED  $1" >&2
    failed=1
  fi
}
failed=0
echo "Checking the site:"
check "https://$site/" 'SQL Heist City'
check "https://$site/lobby" '"matches"'
check "https://$admin/health" '"status":"ok"'
[ "$failed" = 0 ] || exit 1
echo "Released $(git log -1 --format=%h "$sha") to https://$site"
