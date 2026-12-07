#!/usr/bin/env bash
# Starts the release binary, sends a burst of concurrent requests, waits for a
# quiet period, then fails if resident memory (RSS) is above the budget.
#
# The budget only counts on Linux, the deployment target: macOS uses another
# allocator, so numbers taken there show a trend and nothing more.
set -euo pipefail

BUDGET_MB="${BUDGET_MB:-50}"
REQUESTS="${REQUESTS:-100}"
QUIET_SECONDS="${QUIET_SECONDS:-60}"
PORT="${PORT:-18080}"

# Ask cargo where it builds: worktrees may share one CARGO_TARGET_DIR, so the
# binary is not always under ./target.
target_dir() {
  cargo metadata --format-version 1 --no-deps |
    sed -n 's/.*"target_directory":"\([^"]*\)".*/\1/p'
}

if [ -z "${BIN:-}" ]; then
  dir=$(target_dir)
  if [ -z "$dir" ]; then
    echo "cargo metadata did not report a target directory" >&2
    exit 2
  fi
  BIN="$dir/release/mijhar"
fi

url="http://127.0.0.1:${PORT}/api/v1/health"

if [ ! -x "$BIN" ]; then
  echo "missing binary: $BIN (run: cargo build --release -p bi-server)" >&2
  exit 2
fi

BIND_ADDR="127.0.0.1:${PORT}" "$BIN" >/dev/null 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true' EXIT

ready=0
for _ in $(seq 1 50); do
  if curl -fsS -o /dev/null "$url" 2>/dev/null; then
    ready=1
    break
  fi
  sleep 0.1
done
if [ "$ready" -ne 1 ]; then
  echo "server did not answer on $url" >&2
  exit 2
fi

rss_kb() {
  ps -o rss= -p "$pid" | tr -d ' '
}

to_mb() {
  awk -v kb="$1" 'BEGIN { printf "%.1f", kb / 1024 }'
}

start_kb=$(rss_kb)

seq 1 "$REQUESTS" | xargs -P "$REQUESTS" -I{} curl -fsS -o /dev/null "$url"
burst_kb=$(rss_kb)

sleep "$QUIET_SECONDS"
quiet_kb=$(rss_kb)

echo "after start:              $(to_mb "$start_kb") MB"
echo "after ${REQUESTS} requests:       $(to_mb "$burst_kb") MB"
echo "after ${QUIET_SECONDS}s quiet:          $(to_mb "$quiet_kb") MB (budget ${BUDGET_MB} MB)"

# Anonymous memory is the part the allocator holds; file-backed pages are the
# binary itself and the kernel can drop them.
if [ -r "/proc/${pid}/status" ]; then
  grep -E '^(RssAnon|RssFile):' "/proc/${pid}/status"
fi

if [ "$quiet_kb" -gt $((BUDGET_MB * 1024)) ]; then
  echo "FAIL: resident memory is above the budget" >&2
  exit 1
fi
echo "OK"
