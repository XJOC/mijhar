#!/usr/bin/env bash
# Starts the release binary, puts it under load, waits for a quiet period,
# then fails if resident memory (RSS) is above the budget.
#
# With MEM_DB_URL set (a MySQL database holding scripts/mem-seed.sql, or with
# MEM_KIND=postgres a PostgreSQL schema holding scripts/mem-seed.postgres.sql,
# or with MEM_KIND=sqlite a file made from scripts/mem-seed.sqlite.sql), the
# load is the query-path mix of scripts/mem-load.sh, widget runs and value
# lists (the dashboard filters whose values come from a query), all at once.
# Without it, the load is REQUESTS concurrent calls to /health, which measures
# the idle server only.
#
# The budget only counts on Linux, the deployment target: macOS uses another
# allocator, so numbers taken there show a trend and nothing more.
#
# Exit status: 0 within budget, 1 above it, 2 when no measurement was made
# (missing binary, server down, or a load whose answers were not the expected
# ones: a load of errors measures nothing).
set -euo pipefail

BUDGET_MB="${BUDGET_MB:-50}"
REQUESTS="${REQUESTS:-100}"
QUIET_SECONDS="${QUIET_SECONDS:-60}"
PORT="${PORT:-18080}"
here=$(cd "$(dirname "$0")" && pwd)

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
if [ ! -x "$BIN" ]; then
  echo "missing binary: $BIN (run: cargo build --release -p bi-server)" >&2
  exit 2
fi

MEM_WORK=$(mktemp -d)
export BIN MEM_WORK
export DATABASE_PATH="$MEM_WORK/mijhar.db"
export BIND_ADDR="127.0.0.1:${PORT}"
export PUBLIC_URL="http://127.0.0.1:${PORT}"
health="$PUBLIC_URL/api/v1/health"

cleanup() {
  kill "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  rm -rf "$MEM_WORK"
}

fail_setup() {
  echo "$1" >&2
  echo "--- last server log lines ---" >&2
  tail -n 20 "$MEM_WORK/server.log" >&2
  exit 2
}

start_server() {
  "$BIN" >"$MEM_WORK/server.log" 2>&1 &
  pid=$!
  trap cleanup EXIT
  # Poll more often than 100 ms so quick starts are distinguishable.
  for ((attempt = 0; attempt < 500; attempt++)); do
    if curl -fsS -o /dev/null "$health" 2>/dev/null; then
      return 0
    fi
    sleep 0.01
  done
  return 1
}

# Bash's timer works on both macOS and Linux without GNU date.
TIMEFORMAT='ready in: %3R s'
{ time start_server; } || fail_setup "server did not answer on $health"

# One reading in kB: RSS, its anonymous and file-backed parts, and the peak
# RSS so far (VmHWM). Outside Linux only RSS is known; the rest reads "-".
reading() {
  local status="/proc/${pid}/status"
  if [ -r "$status" ]; then
    awk '/^(VmRSS|RssAnon|RssFile|VmHWM):/ { v[$1] = $2 }
      END { print v["VmRSS:"], v["RssAnon:"], v["RssFile:"], v["VmHWM:"] }' "$status"
  else
    echo "$(ps -o rss= -p "$pid" | tr -d ' ') - - -"
  fi
}

mb() {
  if [ "$1" = - ]; then echo -; else awk -v kb="$1" 'BEGIN { printf "%.1f", kb / 1024 }'; fi
}

show() {
  local rss anon file
  read -r rss anon file _ <<<"$2"
  printf '%-22s %6s MB  (anon %s, file %s)\n' "$1" "$(mb "$rss")" "$(mb "$anon")" "$(mb "$file")"
}

start=$(reading)

if [ -n "${MEM_DB_URL:-}" ]; then
  load="query-mix"
  echo "load: query-path mix of 216 requests (100 widget runs, 15 card workbooks, 1 dashboard workbook, 40 value lists, 10 password sign-ins, 50 public link requests)"
  "$here/mem-load.sh" prepare || fail_setup "the setup requests did not answer as expected"
  began=$(date +%s)
  "$here/mem-load.sh" burst || fail_setup "the burst did not answer as expected"
  echo "  burst took $(($(date +%s) - began))s"
  show "after the burst:" "$(reading)"
else
  load="health-only"
  echo "load: /health only. MEM_DB_URL is not set, so the query path is NOT measured."
  seq 1 "$REQUESTS" | xargs -P "$REQUESTS" -I{} curl -fsS -o /dev/null "$health"
fi
burst=$(reading)

sleep "$QUIET_SECONDS"
quiet=$(reading)

read -r start_kb _ <<<"$start"
read -r quiet_kb quiet_anon quiet_file peak_kb <<<"$quiet"
show "after start:" "$start"
show "after the load:" "$burst"
echo "peak (VmHWM):          $(mb "$peak_kb") MB"
show "after ${QUIET_SECONDS}s quiet:" "$quiet"
echo "budget:                ${BUDGET_MB} MB, judged after the quiet period"
echo "result: load=$load start=$(mb "$start_kb") peak=$(mb "$peak_kb") quiet=$(mb "$quiet_kb") anon=$(mb "$quiet_anon") file=$(mb "$quiet_file")"

if [ "$quiet_kb" -gt $((BUDGET_MB * 1024)) ]; then
  echo "FAIL: resident memory is above the budget" >&2
  exit 1
fi
echo "OK"
