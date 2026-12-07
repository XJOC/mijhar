#!/usr/bin/env bash
# Runs scripts/mem-check.sh inside the Docker image, so the 50 MB budget is
# measured where it counts: Linux, glibc, and the runtime image's environment
# (MALLOC_ARENA_MAX=2). RSS comes from /proc inside the container.
#
# The `memcheck` stage is the runtime stage plus curl and ps; the binary and
# its environment are the same ones the image ships.
#
# BUDGET_MB, REQUESTS and QUIET_SECONDS pass through to mem-check.sh.
set -euo pipefail

IMAGE="${IMAGE:-mijhar-memcheck}"

cd "$(dirname "$0")/.."

docker build --target memcheck -t "$IMAGE" .

# `-e NAME` without a value forwards the variable only when it is set here.
docker run --rm -e BUDGET_MB -e REQUESTS -e QUIET_SECONDS "$IMAGE"
