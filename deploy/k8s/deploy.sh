#!/usr/bin/env bash
# Deploys SQL Heist City from its GHCR image to the cluster kubectl points at (Phase 38).
#   deploy/k8s/deploy.sh <local|staging|production> <tag>
#     tag: sha-<commit> (every build of main), a release version (1.2.0), or main
# Environment:
#   SITE_HOST     the game's host, e.g. heist.school.org (required for staging and production)
#   ADMIN_HOST    the admin's host (default admin.$SITE_HOST)
#   IMAGE         the image, without its tag (default ghcr.io/jacobian01/sql-heist-city)
#   SEED=0        skip the content import after the rollout
#   DRY_RUN=1     render and check against the cluster (server-side dry run); change nothing
#   TIMEOUT       how long to wait for each rollout (default 300s)
#   RENDERED      also save the rendered manifests to this file
#   RUNNER=0      leave the code runner alone (deploy/k8s/runner; coding questions stay as they are)
# A rollout that fails is undone: every deployment goes back to its previous version.
set -euo pipefail

overlay=${1:?usage: deploy.sh <local|staging|production> <tag>}
tag=${2:?usage: deploy.sh <local|staging|production> <tag>}
here=$(cd "$(dirname "$0")" && pwd)
image=${IMAGE:-ghcr.io/jacobian01/sql-heist-city}
timeout=${TIMEOUT:-300s}
[ -d "$here/overlays/$overlay" ] || { echo "no overlay $overlay" >&2; exit 2; }
[[ $tag =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]] || { echo "bad image tag: $tag" >&2; exit 2; }
[[ $image =~ ^[a-z0-9][a-z0-9._/:-]*$ ]] || { echo "bad image name: $image" >&2; exit 2; }
ns=$(sed -n 's/^namespace: *//p' "$here/overlays/$overlay/kustomization.yaml")
log() { printf '\n== %s\n' "$*"; }

# --- render: the overlay plus this release's image tag and hosts --------------------------------
work=$(mktemp -d "$here/.release-XXXXXX")
trap 'rm -rf "$work"' EXIT
{
  cat <<EOF
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - ../overlays/$overlay
images:
  - name: ghcr.io/jacobian01/sql-heist-city
    newName: $image
    newTag: $tag
EOF
} > "$work/kustomization.yaml"

overlay_out=$(kubectl kustomize "$here/overlays/$overlay")
if [ -n "${SITE_HOST:-}" ]; then
  admin_host=${ADMIN_HOST:-admin.$SITE_HOST}
  for h in "$SITE_HOST" "$admin_host"; do
    [[ $h =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]] || { echo "bad host name: $h" >&2; exit 2; }
  done
  # Players always arrive over https, except on a local cluster. The certificate is either the
  # Ingress's own (components/tls) or held by a proxy in front of the cluster (Cloudflare).
  scheme=https
  [ "$overlay" = local ] && scheme=http
  cat >> "$work/kustomization.yaml" <<EOF
configMapGenerator:
  - name: heist-config
    behavior: merge
    literals:
      - GAME_ORIGINS=$scheme://$SITE_HOST
      - GOOGLE_REDIRECT_URI=$scheme://$SITE_HOST/auth/google/callback
patches:
  - target:
      kind: Ingress
      name: heist
    patch: |-
      - op: replace
        path: /spec/rules/0/host
        value: $SITE_HOST
      - op: replace
        path: /spec/rules/1/host
        value: $admin_host
EOF
  if grep -q 'secretName: heist-tls' <<<"$overlay_out"; then
    cat >> "$work/kustomization.yaml" <<EOF
      - op: replace
        path: /spec/tls/0/hosts
        value: [$SITE_HOST, $admin_host]
EOF
  fi
fi

rendered="$work/rendered.yaml"
kubectl kustomize "$work" > "$rendered"
# The code runner (Phase 52.8) lives in a namespace of its own; its image tag is its own too.
runner_dir="$here/runner/overlays/$overlay"
runner_rendered=""
if [ "${RUNNER:-1}" != 0 ] && [ -d "$runner_dir" ]; then
  runner_ns=$(sed -n 's/^namespace: *//p' "$runner_dir/kustomization.yaml")
  runner_rendered="$work/runner.yaml"
  kubectl kustomize "$runner_dir" > "$runner_rendered"
fi
if [ -n "${RENDERED:-}" ]; then
  cp "$rendered" "$RENDERED"
  [ -n "$runner_rendered" ] && { echo '---'; cat "$runner_rendered"; } >> "$RENDERED"
fi
if grep -q 'example\.com' "$rendered"; then
  echo "the $overlay overlay needs its hosts: set SITE_HOST (and ADMIN_HOST if not admin.\$SITE_HOST)" >&2
  exit 2
fi
log "deploying $image:$tag to namespace $ns ($(kubectl config current-context))"

if [ "${DRY_RUN:-0}" = 1 ]; then
  [ -n "$runner_rendered" ] && kubectl apply --dry-run=server -f "$runner_rendered"
  kubectl apply --dry-run=server -f "$rendered"
  echo "dry run: nothing changed"
  exit 0
fi

# --- the secrets must exist unless the overlay makes them --------------------------------------
if ! grep -q '^  name: heist-secrets' "$rendered" && ! kubectl -n "$ns" get secret heist-secrets >/dev/null 2>&1; then
  echo "namespace $ns has no heist-secrets Secret: make one first (docs/deployment.md, \"Secrets\")" >&2
  exit 1
fi

# --- the code runner first: the game finds it when it starts ---------------------------------
# A runner that fails to roll out goes back to its previous version, and the game deploys anyway:
# without a runner it leaves coding questions out and SQL carries on.
if [ -n "$runner_rendered" ]; then
  log "code runner in namespace $runner_ns"
  if kubectl apply -f "$runner_rendered" &&
    kubectl -n "$runner_ns" rollout status deploy/heist-runner --timeout="$timeout"; then
    :
  else
    kubectl -n "$runner_ns" get events --sort-by=.lastTimestamp 2>/dev/null | tail -n 15 || true
    kubectl -n "$runner_ns" logs deploy/heist-runner --tail=40 2>/dev/null | sed 's/^/[heist-runner] /' || true
    kubectl -n "$runner_ns" rollout undo deploy/heist-runner 2>/dev/null ||
      echo "heist-runner: no previous version to go back to"
    echo "::warning::the code runner did not start: coding questions stay out of play" >&2
  fi
fi

# --- apply and wait ----------------------------------------------------------------------------
kubectl apply -f "$rendered"

deployments=(heist-game heist-admin heist-web)
rollback() {
  log "rollout failed: recent events"
  kubectl -n "$ns" get events --sort-by=.lastTimestamp | tail -n 25 || true
  for d in "${deployments[@]}"; do
    kubectl -n "$ns" logs "deploy/$d" --tail=40 2>/dev/null | sed "s/^/[$d] /" || true
  done
  log "rolling back to the previous version"
  for d in "${deployments[@]}"; do
    kubectl -n "$ns" rollout undo "deploy/$d" 2>/dev/null || echo "$d: no previous version to go back to"
  done
  for d in "${deployments[@]}"; do
    kubectl -n "$ns" rollout status "deploy/$d" --timeout="$timeout" || true
  done
  exit 1
}

if grep -q '^  name: heist-postgres$' "$rendered"; then
  kubectl -n "$ns" rollout status statefulset/heist-postgres --timeout="$timeout" || rollback
fi
for d in "${deployments[@]}"; do
  kubectl -n "$ns" rollout status "deploy/$d" --timeout="$timeout" || rollback
done

# --- content: import new questions, then the game server reloads them --------------------------
if [ "${SEED:-1}" != 0 ]; then
  job="heist-seed-$(date -u +%Y%m%d%H%M%S)"
  log "importing content ($job)"
  kubectl -n "$ns" create job --from=cronjob/heist-seed "$job"
  if ! kubectl -n "$ns" wait --for=condition=complete "job/$job" --timeout="${SEED_TIMEOUT:-600s}"; then
    kubectl -n "$ns" logs "job/$job" --tail=80 || true
    echo "the content import failed; the new version is running but its content is not loaded" >&2
    exit 1
  fi
  kubectl -n "$ns" logs "job/$job" --tail=20
fi

log "done: $tag is live in $ns"
kubectl -n "$ns" get deploy,statefulset,ingress -o wide
