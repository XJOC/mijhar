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
# On ARM alone LLVM looks through the finished machine code of the program for
# repeats. It finds none that it may take out, and to look it keeps all of that
# code in memory: 5.0 GB in the last step instead of 2.5, for the same file.
ENV CARGO_TARGET_AARCH64_UNKNOWN_LINUX_GNU_RUSTFLAGS="-C llvm-args=-enable-machine-outliner=never"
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

# --- Debian files for deployment and measurement -----------------------------
FROM debian:13.2-slim AS system
RUN groupadd --system --gid 10001 mijhar \
    && useradd --system --uid 10001 --gid mijhar --no-create-home \
        --home-dir /var/lib/mijhar --shell /usr/sbin/nologin mijhar \
    && install -d -o mijhar -g mijhar -m 0750 /var/lib/mijhar

# Keep the tools used by docs/deploy/backup.md, including the restore shell.
# Resolve their libraries and the ELF loader on the target architecture.
FROM system AS runtime-files
COPY --from=server /build/target/release/mijhar /usr/local/bin/mijhar
RUN set -eu; \
    set -- /bin/sh /bin/install /bin/mv /bin/chown /bin/chmod /bin/rm; \
    ldd /usr/local/bin/mijhar "$@" > /tmp/linked; \
    if grep -q 'not found' /tmp/linked; then cat /tmp/linked; exit 1; fi; \
    install -d -m 1777 /rootfs/tmp; \
    awk '$2 == "=>" {print $3} $1 ~ /^\// && $2 ~ /^\(/ {print $1}' /tmp/linked \
        | sort -u | xargs cp -L --parents -t /rootfs; \
    cp -L --parents "$@" /lib/*-linux-gnu/libnss_files.so.2 /lib/*-linux-gnu/libnss_dns.so.2 \
        /etc/passwd /etc/group /etc/nsswitch.conf /etc/host.conf /etc/gai.conf \
        /etc/localtime /etc/os-release /rootfs; \
    cp -a --parents /var/lib/mijhar /usr/share/zoneinfo /usr/lib/locale \
        /usr/share/common-licenses /usr/share/doc/*/copyright /rootfs

# sqlite3 seeds the admin's session and counts query_logs rows.
FROM system AS check-tools
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl procps sqlite3 \
    && rm -rf /var/lib/apt/lists/*

# --- Identical server, allocator settings and user for both targets ----------
FROM scratch AS base
COPY --from=server /build/target/release/mijhar /usr/local/bin/mijhar
# Every thread opens its own glibc arena that stays reserved after a peak;
# two arenas keep that inside the memory budget (PROJECT_PLAN.md 7-12).
# A fixed 16 KiB threshold covers both full 64 KiB output chunks and
# smaller buffers. Matching only full chunks left little headroom after
# the mixed workload (docs/reports/perf-linux.md).
# Avoid retaining extra heap space between bursts, especially when SQLite
# also holds the source database's page cache (docs/reports/perf-main.md).
# 0.0.0.0 only inside the container: the published port decides exposure.
ENV MALLOC_ARENA_MAX=2 \
    MALLOC_MMAP_THRESHOLD_=16384 \
    MALLOC_TOP_PAD_=0 \
    BIND_ADDR=0.0.0.0:8080 \
    DATABASE_PATH=/var/lib/mijhar/mijhar.db
USER 10001:10001

# --- Memory check (`just mem-linux`) -----------------------------------------
FROM base AS memcheck
COPY --from=check-tools / /
COPY scripts/mem-check.sh scripts/mem-load.sh /usr/local/bin/
WORKDIR /var/lib/mijhar
ENV BIN=/usr/local/bin/mijhar
ENTRYPOINT ["/usr/local/bin/mem-check.sh"]

# --- Upgrade check (`just upgrade-linux`) ------------------------------------
# The published server is mounted at /usr/local/bin/published.
FROM node:22.23.4-trixie-slim AS upgradecheck
COPY --from=server /build/target/release/mijhar /usr/local/bin/mijhar
COPY scripts/upgrade-check.mjs /usr/local/lib/
USER node
ENTRYPOINT ["node", "--disable-warning=ExperimentalWarning", "/usr/local/lib/upgrade-check.mjs", "/usr/local/bin/published", "/usr/local/bin/mijhar"]

# --- Runtime (default target) -------------------------------------------------
FROM base AS runtime
COPY --from=runtime-files /rootfs/ /
WORKDIR /var/lib/mijhar
RUN ["/usr/local/bin/mijhar", "--version"]
VOLUME ["/var/lib/mijhar"]
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/mijhar"]
