# syntax=docker/dockerfile:1
# The sealed code runner (Phase 52.8): Piston (https://github.com/engineer-man/piston, MIT) with
# Python built in, so the pod never needs the internet. CI builds it, runs the isolation tests
# against it and publishes it as ghcr.io/<owner>/<repo>-runner (.github/workflows/runner.yml);
# deploy/k8s/runner runs it. linux/amd64 only: Piston publishes no other build.
#
# Piston runs every job in an isolate sandbox, which needs cgroup v2 and a privileged container.

# The same Piston build as `npm run runner:dev` (scripts/runner-dev.mjs).
FROM ghcr.io/engineer-man/piston@sha256:2f66b7456189c4d713aa986d98eccd0b6ee16d26c7ec5f21b30e942756fd127a

# server/src/code/PistonRunner.ts PISTON_VERSIONS: a new version changes both, and the image tag
# (newTag in deploy/k8s/runner/base/kustomization.yaml, which CI publishes and deploys). The
# address and checksum are the package's line in Piston's index
# (https://github.com/engineer-man/piston/releases/download/pkgs/index).
ARG PYTHON_VERSION=3.12.0
ADD --checksum=sha256:abc40b3231fc7e713799da2cd79844545c72b3904a4d2ffcc28c4d133ed21d0b \
    https://github.com/engineer-man/piston/releases/download/pkgs/python-3.12.0.pkg.tar.gz \
    /tmp/python.pkg.tar.gz

# What Piston's own package install does (api/src/package.js), here at build time instead of
# through its API at run time: unpack, cache the package's environment without PWD, OLDPWD, _ and
# SHLVL, and mark it installed. Piston loads every marked package when it starts; its entrypoint
# gives /piston to the piston user.
RUN set -eux; \
    dir="/piston/packages/python/$PYTHON_VERSION"; \
    mkdir -p "$dir"; \
    tar xzf /tmp/python.pkg.tar.gz -C "$dir"; \
    rm /tmp/python.pkg.tar.gz; \
    env -i bash -c "cd '$dir'; source environment; env" \
      | grep -Ev '^(PWD|OLDPWD|_|SHLVL)=' > "$dir/.env"; \
    test -s "$dir/pkg-info.json"; \
    date +%s000 > "$dir/.ppman-installed"

# A submission runs every test in one job (server/src/code/run_tests.py), so a job may take up to
# the whole budget (CODE_LIMITS.totalMs, 12 s) plus Python's start; Piston's own defaults are 3 s
# and 1 KB of output. Each test has its own limits inside the job; these bound the whole job.
ENV PISTON_DISABLE_NETWORKING=true \
    PISTON_RUN_TIMEOUT=20000 \
    PISTON_RUN_CPU_TIME=20000 \
    PISTON_RUN_MEMORY_LIMIT=536870912 \
    PISTON_OUTPUT_MAX_SIZE=2000000 \
    PISTON_MAX_PROCESS_COUNT=64 \
    PISTON_MAX_CONCURRENT_JOBS=16 \
    PISTON_LOG_LEVEL=INFO

LABEL org.opencontainers.image.title="sql-heist-city-runner" \
      org.opencontainers.image.description="SQL Heist City - the sealed code runner (Piston with Python)" \
      org.opencontainers.image.licenses="MIT"
