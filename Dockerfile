# syntax=docker/dockerfile:1.7
# Images for the game server, the admin (with its React UI) and the game page (Phase 20.1, 38).
#   docker build --target server -t heist-server .
#   docker build --target admin  -t heist-admin  .
#   docker build --target client -t heist-client .
# CI builds all three for linux/amd64 and linux/arm64 and publishes them to GHCR
# (.github/workflows/images.yml); Kubernetes runs them from there (deploy/k8s).
# `docker compose up --build` builds and runs all three with PostgreSQL (compose.yaml).
#
# Every image runs as a numeric non-root user and writes only to /tmp (and /data for the game
# server), so it runs with a read-only root filesystem.

ARG NODE_IMAGE=node:24-slim
ARG NGINX_IMAGE=nginxinc/nginx-unprivileged:1.27-alpine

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
RUN npm run build -w @heist/client

# --- the Node services: production packages only -------------------------------------------------
# One runtime stage for both services, so the game and admin images share their large layers.
FROM ${NODE_IMAGE} AS runtime
# tini is PID 1: it forwards SIGTERM to Node (which then shuts down cleanly) and reaps the
# sandbox child processes.
RUN apt-get update \
  && apt-get install -y --no-install-recommends tini \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY admin/package.json admin/
COPY client/package.json client/
# The admin depends on the server and shared workspaces, so this installs what both services need.
RUN --mount=type=cache,target=/root/.npm \
  npm ci --omit=dev --no-audit --no-fund -w @heist/admin -w @heist/server -w @heist/shared
COPY tsconfig.base.json ./
COPY shared shared
COPY server server
COPY admin/package.json admin/tsconfig.json admin/
COPY admin/src admin/src
COPY content content
# /data holds the game server's content snapshot; the services write nothing else but /tmp.
RUN mkdir -p /data && chown 1000:1000 /data
USER 1000:1000
ENTRYPOINT ["/usr/bin/tini", "--"]

# --- game server -------------------------------------------------------------------------------
FROM runtime AS server
ENV PORT=8080 SNAPSHOT_PATH=/data/content-snapshot.db SERVICE_NAME=game
LABEL org.opencontainers.image.title="SQL Heist City game server" \
  org.opencontainers.image.description="Authoritative game server: matches, class rooms, SQL grading"
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=30s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--import", "tsx", "server/src/main.ts"]

# --- admin and account service -----------------------------------------------------------------
FROM runtime AS admin
ENV PORT=8081 SERVICE_NAME=admin
LABEL org.opencontainers.image.title="SQL Heist City admin" \
  org.opencontainers.image.description="Admin API and UI, student sign-in, question and class management"
COPY --from=admin-build /app/admin/ui/dist admin/ui/dist
EXPOSE 8081
HEALTHCHECK --interval=15s --timeout=3s --start-period=30s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--import", "tsx", "admin/src/main.ts"]

# --- game page (static) ------------------------------------------------------------------------
# nginx-unprivileged: runs as uid 101 on port 8080 and keeps its temp files in /tmp.
FROM ${NGINX_IMAGE} AS client
LABEL org.opencontainers.image.title="SQL Heist City web" \
  org.opencontainers.image.description="The game page: static files served by nginx"
COPY --from=client-build /app/client/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
