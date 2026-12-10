#!/usr/bin/env bash
# The whole stack on a local cluster from images built on this machine (Phase 38):
#   deploy/k8s/local-up.sh
# Needs Docker, kubectl and minikube (`minikube start` and `minikube addons enable ingress`).
# For kind set LOAD=kind; for Docker Desktop's own Kubernetes set LOAD=none.
# Then: kubectl -n ingress-nginx port-forward svc/ingress-nginx-controller 8089:80
#   game  http://heist.localhost:8089     admin  http://admin.heist.localhost:8089
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
prefix=ghcr.io/jacobian01/sql-heist-city
tag=${TAG:-local-$(date +%s)}

for target in server admin client; do
  docker build --target "$target" -t "$prefix/$target:$tag" "$root"
  case ${LOAD:-minikube} in
    minikube) minikube image load "$prefix/$target:$tag" ;;
    kind) kind load docker-image "$prefix/$target:$tag" ;;
    none) ;;
    *) echo "LOAD must be minikube, kind or none" >&2; exit 2 ;;
  esac
done

[ -f "$here/overlays/local/secrets.env" ] || "$here/make-secrets.sh" "$here/overlays/local/secrets.env"
"$here/deploy.sh" local "$tag"
echo
echo "kubectl -n ingress-nginx port-forward svc/ingress-nginx-controller 8089:80"
echo "  game  http://heist.localhost:8089     admin  http://admin.heist.localhost:8089"
echo "  first admin: ADMIN_EMAIL / ADMIN_PASSWORD in deploy/k8s/overlays/local/secrets.env"
