#!/usr/bin/env bash
# Starts the release binary, puts it under load, waits for a quiet period,
# then fails if resident memory (RSS) is above the budget.
#
# With MEM_DB_URL set (a MySQL database holding scripts/mem-seed.sql), the
# load is the query-path mix of scripts/mem-load.sh followed by value-list
# requests (the dashboard filters whose values come from a query). Without it,
# the load is REQUESTS concurrent calls to /health, which measures the idle
# server only.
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

"$BIN" >"$MEM_WORK/server.log" 2>&1 &
pid=$!
cleanup() {
  kill "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  rm -rf "$MEM_WORK"
}
trap cleanup EXIT

fail_setup() {
  echo "$1" >&2
  echo "--- last server log lines ---" >&2
  tail -n 20 "$MEM_WORK/server.log" >&2
  exit 2
}

ready=0
for _ in $(seq 1 50); do
  if curl -fsS -o /dev/null "$health" 2>/dev/null; then
    ready=1
    break
  fi
  sleep 0.1
done
[ "$ready" -eq 1 ] || fail_setup "server did not answer on $health"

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

# The value-list requests: two dashboard filters whose lists are queries on the
# seeded table, `whole` (500 rows, kept by the cache after its first answer)
# and `cut` (the whole table, cut at 1000 rows and never kept, so each request
# reads the database again). 30 and 10 requests, all at once, asked for as the
# page does. Runs after the burst, so the burst's own counts stay exact.
values_burst() {
  local dashboard project body filter i code failed=0
  # shellcheck source=/dev/null
  . "$MEM_WORK/state"
  dashboard=$(sqlite3 -cmd ".timeout 5000" "$DATABASE_PATH" "SELECT MIN(id) FROM dashboards;")
  project=$(sqlite3 -cmd ".timeout 5000" "$DATABASE_PATH" "SELECT MIN(id) FROM projects;")
  body="{\"title\":\"mem\",\"description\":\"\",\"layout\":\"seamed\",\"filters\":[
    {\"name\":\"n\",\"label\":\"n\",\"kind\":\"number\",\"multiple\":false,\"allowed_values\":[]},
    {\"name\":\"whole\",\"label\":\"whole\",\"kind\":\"number\",\"multiple\":false,\"allowed_values\":[],
     \"values_query\":{\"project_id\":$project,\"sql\":\"SELECT id, label FROM big WHERE id <= 500\"}},
    {\"name\":\"cut\",\"label\":\"cut\",\"kind\":\"number\",\"multiple\":false,\"allowed_values\":[],
     \"values_query\":{\"project_id\":$project,\"sql\":\"SELECT id, label FROM big\"}}]}"
  code=$(curl -sS -o /dev/null -w '%{http_code}' -X PUT \
    -H "Origin: $PUBLIC_URL" -H "Cookie: mijhar_session=$TOKEN" \
    -H 'Content-Type: application/json' -d "$body" \
    "$PUBLIC_URL/api/v1/admin/dashboards/$dashboard")
  if [ "$code" != 200 ]; then
    echo "mem-check: saving the value-list filters answered $code" >&2
    return 1
  fi

  local before pids=()
  before=$(sqlite3 -cmd ".timeout 5000" "$DATABASE_PATH" "SELECT COALESCE(MAX(id), 0) FROM query_logs;")
  rm -f "$MEM_WORK"/values.*
  i=0
  for filter in $(printf 'whole %.0s' $(seq 1 30)) $(printf 'cut %.0s' $(seq 1 10)); do
    i=$((i + 1))
    (
      curl -sS -w '%{stderr}%{http_code}\n' \
        -H "Origin: $PUBLIC_URL" -H "Cookie: mijhar_session=$TOKEN" \
        "$PUBLIC_URL/api/v1/dashboards/$dashboard/filters/$filter/values" \
        2>"$MEM_WORK/values.$i.code" | tail -c 64 >"$MEM_WORK/values.$i.tail"
      echo "$filter" >"$MEM_WORK/values.$i.filter"
    ) &
    pids+=($!)
  done
  # Only these requests: a bare `wait` would also wait for the server.
  wait "${pids[@]}"
  local whole_ok=0 cut_ok=0 file base
  for file in "$MEM_WORK"/values.*.code; do
    base=${file%.code}
    [ "$(tail -n 1 "$file")" = 200 ] || continue
    case "$(cat "$base.filter")" in
    whole) ! grep -q '"truncated":false' "$base.tail" || whole_ok=$((whole_ok + 1)) ;;
    cut) ! grep -q '"truncated":true' "$base.tail" || cut_ok=$((cut_ok + 1)) ;;
    esac
  done
  echo "  value lists: whole $whole_ok of 30 answered 200 and complete, cut $cut_ok of 10 answered 200 and cut"
  [ "$whole_ok" -eq 30 ] && [ "$cut_ok" -eq 10 ] || failed=1

  # A cut list is never kept, so each of the 10 reached the engine; a whole
  # one reached it at least once, and the rest came from the cache.
  local cut_runs whole_runs
  cut_runs=$(sqlite3 -cmd ".timeout 5000" "$DATABASE_PATH" \
    "SELECT COUNT(*) FROM query_logs WHERE id > $before AND widget_id IS NULL AND status = 'truncated';")
  whole_runs=$(sqlite3 -cmd ".timeout 5000" "$DATABASE_PATH" \
    "SELECT COUNT(*) FROM query_logs WHERE id > $before AND widget_id IS NULL AND status = 'ok';")
  echo "  engine runs: cut $cut_runs of 10, whole $whole_runs (cache hits: $((30 - whole_runs)) of 30)"
  if [ "$cut_runs" -ne 10 ] || [ "$whole_runs" -lt 1 ]; then
    echo "mem-check: the value lists did not reach the engine as expected" >&2
    failed=1
  fi
  return "$failed"
}

start=$(reading)

if [ -n "${MEM_DB_URL:-}" ]; then
  load="query-mix"
  echo "load: query-path mix of 100 requests, then 40 value-list requests"
  "$here/mem-load.sh" prepare || fail_setup "the setup requests did not answer as expected"
  began=$(date +%s)
  "$here/mem-load.sh" burst || fail_setup "the burst did not answer as expected"
  echo "  burst took $(($(date +%s) - began))s"
  show "after the burst:" "$(reading)"
  values_burst || fail_setup "the value-list requests did not answer as expected"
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
