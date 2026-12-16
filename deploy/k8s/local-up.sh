#!/usr/bin/env bash
# The whole stack on a local cluster from the image built on this machine (Phase 38):
#   deploy/k8s/local-up.sh
# Needs Docker, kubectl and minikube (`minikube start` and `minikube addons enable ingress`).
# For kind set LOAD=kind; for Docker Desktop's own Kubernetes set LOAD=none.
# Then: kubectl -n ingress-nginx port-forward svc/ingress-nginx-controller 8089:80
#   game  http://heist.localhost:8089     admin  http://admin.heist.localhost:8089
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
image=ghcr.io/jacobian01/sql-heist-city
tag=${TAG:-local-$(date +%s)}

docker build -t "$image:$tag" "$root"
case ${LOAD:-minikube} in
  minikube) minikube image load "$image:$tag" ;;
  kind) kind load docker-image "$image:$tag" ;;
  none) ;;
  *) echo "LOAD must be minikube, kind or none" >&2; exit 2 ;;
esac

# The code runner (Phase 52.8), at the tag the manifests ask for. Piston is amd64 only (emulated on
# Apple silicon). If it cannot be built, the game runs without it and leaves coding questions out.
runner_image=$(sed -n 's/^ *newName: *//p' "$here/runner/base/kustomization.yaml")
runner_tag=$(sed -n 's/^ *newTag: *//p' "$here/runner/base/kustomization.yaml")
export RUNNER=1
if docker build --platform linux/amd64 -t "$runner_image:$runner_tag" "$root/deploy/runner"; then
  case ${LOAD:-minikube} in
    minikube) minikube image load "$runner_image:$runner_tag" ;;
    kind) kind load docker-image "$runner_image:$runner_tag" ;;
  esac
else
  echo "the code runner image did not build: deploying without it (coding questions off)" >&2
  RUNNER=0
fi

[ -f "$here/overlays/local/secrets.env" ] || "$here/make-secrets.sh" "$here/overlays/local/secrets.env"
"$here/deploy.sh" local "$tag"
echo
echo "kubectl -n ingress-nginx port-forward svc/ingress-nginx-controller 8089:80"
echo "  game  http://heist.localhost:8089     admin  http://admin.heist.localhost:8089"
echo "  first admin: ADMIN_EMAIL / ADMIN_PASSWORD in deploy/k8s/overlays/local/secrets.env"
