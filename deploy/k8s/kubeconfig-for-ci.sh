#!/usr/bin/env bash
# Writes a kubeconfig for the heist-deployer account of one namespace, for the GitHub
# environment secret KUBE_CONFIG. Run it with your own (admin) kubectl context, after
# `kubectl apply -k deploy/k8s/cluster`. The token is written to the file, never printed.
#   deploy/k8s/kubeconfig-for-ci.sh heist-staging staging.kubeconfig
#   deploy/k8s/kubeconfig-for-ci.sh heist         production.kubeconfig
# The API server address must be reachable from GitHub's runners.
set -euo pipefail
ns=${1:?usage: kubeconfig-for-ci.sh <namespace> <out-file>}
out=${2:?usage: kubeconfig-for-ci.sh <namespace> <out-file>}
[ -e "$out" ] && { echo "$out already exists; not overwriting it" >&2; exit 1; }
context=$(kubectl config current-context)
cluster=$(kubectl config view --minify -o jsonpath='{.contexts[0].context.cluster}')
server=$(kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}')
token=$(kubectl -n "$ns" get secret heist-deployer-token -o jsonpath='{.data.token}' | base64 -d)
ca=$(kubectl -n "$ns" get secret heist-deployer-token -o jsonpath='{.data.ca\.crt}')
[ -n "$token" ] || { echo "no token yet in $ns/heist-deployer-token" >&2; exit 1; }
umask 077
cat > "$out" <<EOF
apiVersion: v1
kind: Config
clusters:
  - name: $cluster
    cluster:
      server: $server
      certificate-authority-data: $ca
users:
  - name: heist-deployer
    user:
      token: $token
contexts:
  - name: heist-deployer@$cluster
    context:
      cluster: $cluster
      namespace: $ns
      user: heist-deployer
current-context: heist-deployer@$cluster
EOF
echo "wrote $out for $ns on $server (from context $context); store it as KUBE_CONFIG, then delete the file"
