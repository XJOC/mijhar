# syntax=docker/dockerfile:1
#
# Multi-stage build of the `mijhar` server.
#   docker build -t mijhar .
#   docker run -p 8080:8080 -v mijhar-data:/var/lib/mijhar --env-file .env mijhar
#
# Base images are pinned to one Debian release (trixie, glibc): the 50 MB
# memory budget and MALLOC_ARENA_MAX are measured against glibc's allocator,
# so musl/Alpine would measure a different program.

# --- Web UI -----------------------------------------------------------------
FROM node:22.23.4-trixie-slim AS web
WORKDIR /build/frontend
# The lockfile comes before the sources so `npm ci` stays cached until a
# dependency changes.
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# --- Server -----------------------------------------------------------------
FROM rust:1.100.1-slim-trixie AS server
WORKDIR /build
# Compile the dependencies against stub crates first: this layer only changes
# with a manifest or Cargo.lock, so editing the code does not rebuild them.
COPY Cargo.toml Cargo.lock ./
COPY crates/bi-engine/Cargo.toml crates/bi-engine/
COPY crates/bi-store/Cargo.toml crates/bi-store/
COPY crates/bi-server/Cargo.toml crates/bi-server/
# `bi-server` uses this one as a library, for `mijhar import-metabase`.
COPY tools/metabase-import/Cargo.toml tools/metabase-import/
RUN mkdir crates/bi-engine/src crates/bi-store/src crates/bi-server/src \
        tools/metabase-import/src \
    && touch crates/bi-engine/src/lib.rs crates/bi-store/src/lib.rs \
        tools/metabase-import/src/lib.rs \
    && echo 'fn main() {}' > crates/bi-server/src/main.rs \
    && echo 'fn main() {}' > tools/metabase-import/src/main.rs \
    && cargo build --release --locked -p bi-server \
    && rm -rf crates/*/src tools/*/src
COPY crates/ crates/
COPY tools/metabase-import/src/ tools/metabase-import/src/
# The built UI sits where the server will embed it from (`rust-embed`).
COPY --from=web /build/frontend/dist frontend/dist
# COPY keeps the host's modification times, which can be older than the stub
# build; touching the sources makes cargo rebuild the workspace crates.
RUN find crates tools -name '*.rs' -exec touch {} + \
    && cargo build --release --locked -p bi-server

# --- Runtime base, shared by the image and the memory check ------------------
FROM debian:13.2-slim AS base
RUN groupadd --system --gid 10001 mijhar \
    && useradd --system --uid 10001 --gid mijhar --no-create-home \
        --home-dir /var/lib/mijhar --shell /usr/sbin/nologin mijhar \
    && install -d -o mijhar -g mijhar -m 0750 /var/lib/mijhar
COPY --from=server /build/target/release/mijhar /usr/local/bin/mijhar
# Every thread opens its own glibc arena that stays reserved after a peak;
# two arenas keep that inside the memory budget (PROJECT_PLAN.md 7-12).
# Match the 64 KiB output chunks in bi-engine. At 128 KiB even a large
# result consists of allocations below the threshold and can stay resident
# after the last response. This also covers the 9 MiB Argon2 allocation.
# 0.0.0.0 only inside the container: the published port decides exposure.
ENV MALLOC_ARENA_MAX=2 \
    MALLOC_MMAP_THRESHOLD_=65536 \
    BIND_ADDR=0.0.0.0:8080 \
    DATABASE_PATH=/var/lib/mijhar/mijhar.db
WORKDIR /var/lib/mijhar
USER 10001:10001

# --- Memory check (`just mem-linux`): the runtime plus curl, ps, sqlite3 -----
# sqlite3 seeds the admin's session and counts query_logs rows.
FROM base AS memcheck
USER root
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl procps sqlite3 \
    && rm -rf /var/lib/apt/lists/*
COPY scripts/mem-check.sh scripts/mem-load.sh /usr/local/bin/
USER 10001:10001
ENV BIN=/usr/local/bin/mijhar
ENTRYPOINT ["/usr/local/bin/mem-check.sh"]

# --- Runtime (default target) -------------------------------------------------
FROM base AS runtime
VOLUME ["/var/lib/mijhar"]
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/mijhar"]
