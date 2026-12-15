# syntax=docker/dockerfile:1.7
# One image for the whole game (Phase 38). Its first argument says which part to run:
#   docker build -t heist .
#   docker run heist server    the game server: matches, class rooms, SQL grading
#   docker run heist admin     the admin API and UI, and student sign-in
#   docker run heist web       the game page's files
#   docker run heist seed      import content/questions into the database, then exit
# Each listens on PORT (8080 unless set). CI builds it for linux/amd64 and linux/arm64 and
# publishes it to GHCR as ghcr.io/jacobian01/sql-heist-city (.github/workflows/ci.yml); Kubernetes
# runs it three times, once per part (deploy/k8s). `docker compose up --build` runs it with
# PostgreSQL (compose.yaml). scripts/container-entrypoint.sh picks the part.
#
# It runs as a numeric non-root user and writes only to /tmp (and /data with no argument), so
# it runs with a read-only root filesystem.

ARG NODE_IMAGE=node:24-slim

# --- everything needed to build ------------------------------------------------------------------
# Runs on the builder's own platform: its output (the UI bundles) is the same for every
# architecture, so a multi-arch build does not emulate Vite.
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY admin/package.json admin/
COPY client/package.json client/
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY scripts scripts
COPY docs/legal docs/legal
COPY shared shared
COPY server server
COPY admin admin
COPY client client
# The legal pages are built from docs/legal into both apps' public folders before Vite runs.
RUN node scripts/build-legal.mjs

FROM build AS admin-build
RUN npm run build -w @heist/admin

FROM build AS client-build
# Compressed copies (.br, .gz) next to the files: the web part sends them as they are.
RUN npm run build -w @heist/client \
  && node --import tsx server/src/tools/precompressCli.ts client/dist

# --- the image: production packages only -------------------------------------------------------
FROM ${NODE_IMAGE} AS app
# tini is PID 1: it forwards SIGTERM to Node (which then shuts down cleanly) and reaps the
# sandbox child processes. PostgreSQL's programs are for the one-container mode (no argument),
# which runs its own database in /data; the other parts use DATABASE_URL. Debian is told not to
# make its own cluster, as in the official postgres image.
RUN apt-get update \
  && apt-get install -y --no-install-recommends tini postgresql-common \
  && sed -ri 's/#(create_main_cluster) .*$/\1 = false/' /etc/postgresql-common/createcluster.conf \
  && apt-get install -y --no-install-recommends postgresql \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY admin/package.json admin/
COPY client/package.json client/
# The admin depends on the server and shared workspaces, so this installs what every part needs.
RUN --mount=type=cache,target=/root/.npm \
  npm ci --omit=dev --no-audit --no-fund -w @heist/admin -w @heist/server -w @heist/shared
COPY tsconfig.base.json ./
COPY shared shared
COPY server server
COPY admin/package.json admin/tsconfig.json admin/
COPY admin/src admin/src
COPY content content
COPY --from=admin-build /app/admin/ui/dist admin/ui/dist
COPY --from=client-build /app/client/dist client/dist
COPY --chmod=755 scripts/container-entrypoint.sh /usr/local/bin/heist
# /data holds the one-container mode's database and secrets; nothing else is written but /tmp.
RUN mkdir -p /data && chown 1000:1000 /data
USER 1000:1000
LABEL org.opencontainers.image.title="SQL Heist City" \
  org.opencontainers.image.description="The game server, the admin and the game page in one image: run it as server, admin or web"
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=30s CMD ["heist", "health"]
ENTRYPOINT ["/usr/bin/tini", "--", "heist"]
