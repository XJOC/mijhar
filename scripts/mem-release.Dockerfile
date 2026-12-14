# Measurement tools only. Keep the Debian base in sync with the runtime.
ARG MEM_RELEASE_IMAGE
FROM debian:13.2-slim AS check-tools
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl procps sqlite3 \
    && rm -rf /var/lib/apt/lists/*

# Inherit the published binary, account and allocator configuration.
FROM ${MEM_RELEASE_IMAGE} AS memcheck
COPY --from=check-tools / /
COPY mem-check.sh mem-load.sh /usr/local/bin/
ENV BIN=/usr/local/bin/mijhar
RUN ["/usr/local/bin/mijhar", "--version"]
ENTRYPOINT ["/usr/local/bin/mem-check.sh"]
