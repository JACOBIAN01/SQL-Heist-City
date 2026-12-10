#!/usr/bin/env bash
# Writes a new env file for the heist-secrets Secret with random values. Nothing is printed.
#   deploy/k8s/make-secrets.sh <file> [first-admin-email]
# Use it as overlays/local/secrets.env (local-up.sh does), or for a real cluster:
#   kubectl -n heist create secret generic heist-secrets --from-env-file=<file>
# or paste the whole file into the GitHub environment secret APP_ENV (deploy.yml syncs it).
# Hex values only, so the password is safe inside DATABASE_URL.
set -euo pipefail
file=${1:?usage: make-secrets.sh <file> [first-admin-email]}
email=${2:-admin@heist.test}
if [ -e "$file" ]; then
  echo "$file already exists; not overwriting it" >&2
  exit 1
fi
hex() { openssl rand -hex "$1"; }
pg=$(hex 24)
umask 077
cat > "$file" <<EOF
# heist-secrets (docs/deployment.md, "Secrets"). Keep this file out of git.
# In-cluster PostgreSQL (components/postgres). For a managed database, change DATABASE_URL.
POSTGRES_PASSWORD=$pg
DATABASE_URL=postgres://heist:$pg@heist-postgres:5432/heist
TICKET_SECRET=$(hex 32)
COOKIE_SECRET=$(hex 32)
INTERNAL_SECRET=$(hex 32)
# The first admin, created on an empty database. Sign in, then change the password.
ADMIN_EMAIL=$email
ADMIN_PASSWORD=$(hex 16)
# Student sign-in with Google (docs/identity.md); off while empty.
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
EOF
echo "wrote $file (only you can read it); the first admin is $email, password in ADMIN_PASSWORD"
