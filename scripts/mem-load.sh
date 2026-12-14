#!/usr/bin/env bash
# The query-path load of the memory check, run by scripts/mem-check.sh against
# a server it started. The project database must hold scripts/mem-seed.sql.
#
#   mem-load.sh prepare     admin, session, project, widgets and a dashboard
#                           with two value-list filters, then one request of
#                           each widget class (this also warms the cache)
#   mem-load.sh burst       the mix, all at once, then checks every answer and
#                           counts cache hits and engine runs. A dashboard
#                           workbook of 5 cards with 5,000 rows each (`dashx`)
#                           is made at the same time, outside the mix, because
#                           the server makes one workbook at a time
#   mem-load.sh one C K     one request of class C (used by the two above)
#
# Needs BIN, DATABASE_PATH, PUBLIC_URL (the server's address) and MEM_WORK (a
# private directory). The project reads its database URL from MEM_DB_URL,
# which only the server's environment holds. MEM_KIND (mysql, postgres or
# sqlite, default mysql) and MEM_DB_NAME (default memdb: the database for
# MySQL, the schema for PostgreSQL; SQLite's is always main) say which engine
# MEM_DB_URL points at; the data is scripts/mem-seed.sql,
# scripts/mem-seed.postgres.sql or scripts/mem-seed.sqlite.sql (a file for
# `sqlite3`, whose URL is sqlite:// and its absolute path).
set -euo pipefail

: "${BIN:?}" "${DATABASE_PATH:?}" "${PUBLIC_URL:?}" "${MEM_WORK:?}"
STATE="$MEM_WORK/state"
ADMIN_EMAIL="mem-check@example.com"
# A SQLite file has one database, and its name is main.
if [ "${MEM_KIND:-mysql}" = sqlite ]; then DB_NAME=main; else DB_NAME="${MEM_DB_NAME:-memdb}"; fi

# The mix: class and count. Indices from 1 keep the filter values of the
# burst apart from the ones `prepare` used, so only `cached` can hit. The
# value lists are asked for as the page asks: `values` is a list of 500 rows
# that the cache keeps after its first answer, `valuescut` the whole table,
# cut at the project's row limit and never kept, so each one reads the
# database again.
MIX="cached 20
small 30
near 15
cut 15
csv 10
csvcut 5
xlsx 10
xlsxcut 5
rows 10
guard 5
values 30
valuescut 10
signin 4
signinbad 6
publicpage 20
publicrun 30"

# Password sign-in: `signin` is the admin with the right password, `signinbad`
# an unknown email each time (a wrong answer, and a fresh counter per email, so
# the five-attempts rule never blocks the mix). Each hash takes 9 MiB, one at a
# time, so these requests test that the peak does not grow with the crowd.
MEM_PASSWORD="mem-check-password"

# `rows` asks for the rows behind a clicked mark: half of `big` matches, so
# every answer is cut at a page's 1000 rows, and none of them is cached.
# Expected answer per class: HTTP status and whether the result is cut.
expected() {
  case "$1" in
  cut | csvcut | xlsxcut | valuescut | rows) echo "200 yes" ;;
  guard) echo "422 no" ;;
  signin) echo "200 no" ;;
  signinbad) echo "401 no" ;;
  *) echo "200 no" ;;
  esac
}

sha256() {
  if command -v sha256sum >/dev/null; then sha256sum; else shasum -a 256; fi | cut -d' ' -f1
}

sql() {
  sqlite3 -cmd ".timeout 5000" "$DATABASE_PATH" "$1"
}

# POSTs JSON to an admin route and prints the new entity's id.
create() {
  local out code
  out=$(curl -sS -X POST -w '\n%{http_code}' \
    -H "Origin: $PUBLIC_URL" -H "Cookie: mijhar_session=$TOKEN" \
    -H 'Content-Type: application/json' -d "$2" "$PUBLIC_URL/api/v1/admin/$1")
  code=${out##*$'\n'}
  if [ "$code" != 201 ]; then
    echo "mem-load: POST /admin/$1 answered $code: ${out%$'\n'*}" >&2
    return 1
  fi
  printf '%s\n' "$out" | grep -o '"id":[0-9]*' | awk -F: 'NR == 1 { print $2 }'
}

widget() {
  create widgets "{\"dashboard_id\":$DASHBOARD,\"project_id\":$project,\"title\":\"$1\",\"chart_type\":\"table\",
    \"sql_query\":\"$2\",\"visual_config\":{\"x\":null,\"y\":[]},\"position\":0,\"width\":2,\"height\":2}"
}

prepare() {
  "$BIN" create-admin --email "$ADMIN_EMAIL" >/dev/null
  printf '%s\n' "$MEM_PASSWORD" | "$BIN" set-password "$ADMIN_EMAIL" >/dev/null
  # The cookie holds the raw id and the table its SHA-256, as a sign-in would
  # leave them; the release binary has no dev-login route.
  TOKEN=$(od -An -tx1 -N16 /dev/urandom | tr -d ' \n')
  sql "INSERT INTO sessions (id, user_id, expires_at)
       SELECT '$(printf '%s' "$TOKEN" | sha256)', id, datetime('now', '+1 day')
       FROM users WHERE email = '$ADMIN_EMAIL';"

  local project folder
  project=$(create projects "{\"name\":\"mem\",\"slug\":\"mem\",\"kind\":\"${MEM_KIND:-mysql}\",
    \"env_url_key\":\"MEM_DB_URL\",\"connection\":null,\"db_name\":\"$DB_NAME\",\"max_connections\":4,
    \"max_rows\":1000000,\"max_bytes\":8388608,\"query_timeout_ms\":30000,\"is_active\":true}")
  folder=$(create folders "{\"parent_id\":null,\"name\":\"mem\",\"sort_order\":0}")
  DASHBOARD=$(create dashboards "{\"folder_id\":$folder,\"title\":\"mem\",\"description\":\"\",
    \"filters\":[{\"name\":\"n\",\"label\":\"n\",\"kind\":\"number\",\"multiple\":false,\"allowed_values\":[]},
    {\"name\":\"whole\",\"label\":\"whole\",\"kind\":\"number\",\"multiple\":false,\"allowed_values\":[],
     \"values_query\":{\"project_id\":$project,\"sql\":\"SELECT id, label FROM big WHERE id <= 500\"}},
    {\"name\":\"cut\",\"label\":\"cut\",\"kind\":\"number\",\"multiple\":false,\"allowed_values\":[],
     \"values_query\":{\"project_id\":$project,\"sql\":\"SELECT id, label FROM big\"}}]}")
  local export_dashboard
  export_dashboard=$(create dashboards "{\"folder_id\":$folder,\"title\":\"export\",\"description\":\"\",\"filters\":[]}")
  for card in 1 2 3 4 5; do
    DASHBOARD=$export_dashboard widget "export $card" 'SELECT id, label, amount FROM big WHERE id <= 5000' >/dev/null
  done
  # A public link on the dashboard, with the card its visitors run. Its 50
  # requests in the burst stay under the 120 a minute one link may make.
  local public_widget public_out public_token
  public_widget=$(widget public 'SELECT COUNT(*) AS c FROM big WHERE id <= {{n}}')
  public_out=$(curl -sS -X POST -H "Origin: $PUBLIC_URL" -H "Cookie: mijhar_session=$TOKEN" \
    -H 'Content-Type: application/json' -d '{"filters":{"n":["777"]}}' \
    "$PUBLIC_URL/api/v1/admin/dashboards/$DASHBOARD/public-links")
  public_token=$(printf '%s' "$public_out" | grep -o '"token":"[0-9a-f]*"' | cut -d'"' -f4)
  [ -n "$public_token" ] || { echo "mem-load: no public link was made" >&2; return 1; }
  local rows_widget
  rows_widget=$(create widgets "{\"dashboard_id\":$DASHBOARD,\"project_id\":$project,\"title\":\"rows\",\"chart_type\":\"bar\",
    \"sql_query\":\"SELECT id % 2 AS half, COUNT(*) AS c FROM big GROUP BY half\",
    \"rows_sql\":\"SELECT id, label, amount, id % 2 AS half FROM big\",
    \"visual_config\":{\"x\":\"half\",\"y\":[\"c\"]},\"position\":1,\"width\":2,\"height\":2}")
  {
    echo "TOKEN=$TOKEN"
    echo "DASHBOARD=$DASHBOARD"
    echo "EXPORT_DASHBOARD=$export_dashboard"
    echo "W_CACHED=$(widget cached 'SELECT id, label, amount FROM big WHERE id <= 20')"
    echo "W_SMALL=$(widget small 'SELECT COUNT(*) AS c, SUM(id) AS s FROM big WHERE id <= {{n}}')"
    echo "W_NEAR=$(widget near 'SELECT id, label, amount FROM big WHERE id <= {{n}}')"
    echo "W_BIG=$(widget big 'SELECT id, label, amount FROM big')"
    echo "W_GUARD=$(widget guard 'DELETE FROM big WHERE id = 0')"
    echo "W_ROWS=$rows_widget"
    echo "W_PUBLIC=$public_widget"
    echo "PUBLIC_TOKEN=$public_token"
  } >"$STATE"

  local class failed=0
  for class in cached small near cut csv csvcut xlsx xlsxcut dashx rows guard signin signinbad publicpage publicrun; do
    check_one "$class" "$("$0" one "$class" 0)" || failed=1
  done
  return "$failed"
}

# Sends one request and prints: class, status, cut (yes/no), body bytes, elapsed seconds.
one() {
  # shellcheck source=/dev/null
  . "$STATE"
  local class=$1 k=$2 url body filters='{}' send=(-X GET)
  case "$class" in
  cached) url="widgets/$W_CACHED/run" ;;
  small) url="widgets/$W_SMALL/run" filters="{\"n\":[\"$((100 + k))\"]}" ;;
  near) url="widgets/$W_NEAR/run" filters="{\"n\":[\"$((8000 + k))\"]}" ;;
  cut) url="widgets/$W_BIG/run" ;;
  csv) url="widgets/$W_NEAR/export.csv" filters="{\"n\":[\"$((8000 + k))\"]}" ;;
  csvcut) url="widgets/$W_BIG/export.csv" ;;
  xlsx) url="widgets/$W_NEAR/export.xlsx" filters="{\"n\":[\"$((8000 + k))\"]}" ;;
  xlsxcut) url="widgets/$W_BIG/export.xlsx" ;;
  dashx) url="dashboards/$EXPORT_DASHBOARD/export.xlsx" ;;
  rows) url="widgets/$W_ROWS/rows" ;;
  guard) url="widgets/$W_GUARD/run" ;;
  publicpage) url="public/$PUBLIC_TOKEN" ;;
  publicrun) url="public/$PUBLIC_TOKEN/widgets/$W_PUBLIC/run" ;;
  values) url="dashboards/$DASHBOARD/filters/whole/values" ;;
  valuescut) url="dashboards/$DASHBOARD/filters/cut/values" ;;
  signin) url="auth/password" body="{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$MEM_PASSWORD\"}" ;;
  signinbad) url="auth/password" body="{\"email\":\"nobody-$k@example.com\",\"password\":\"$MEM_PASSWORD\"}" ;;
  *) echo "mem-load: unknown class $class" >&2 && return 2 ;;
  esac
  case "$class" in
  values | valuescut | publicpage) ;;
  publicrun) send=(-X POST) ;;
  signin | signinbad) send=(-X POST -H 'Content-Type: application/json' -d "$body") ;;
  rows) send=(-X POST -H 'Content-Type: application/json' -d '{"filters":{},"by":{"column":"half","value":"1"}}') ;;
  dashx) send=(-X POST -H 'Content-Type: application/json' -d '{"filters":{},"tab_id":null}') ;;
  *) send=(-X POST -H 'Content-Type: application/json' -d "{\"filters\":$filters}") ;;
  esac
  local tmp status bytes elapsed cut=no
  tmp=$(mktemp -d "$MEM_WORK/req.XXXXXX")
  # Only the last bytes of the body are kept: they say whether a JSON result
  # was cut, and a hundred bodies of 8 MB would otherwise land on disk.
  curl -sS "${send[@]}" -D "$tmp/headers" -w '%{stderr}%{http_code} %{size_download} %{time_total}\n' \
    -H "Origin: $PUBLIC_URL" -H "Cookie: mijhar_session=$TOKEN" \
    "$PUBLIC_URL/api/v1/$url" 2>"$tmp/meta" | tail -c 64 >"$tmp/tail" || return 1
  read -r status bytes elapsed <"$tmp/meta"
  if grep -q '"truncated":true' "$tmp/tail" || grep -qi '^x-truncated: *true' "$tmp/headers"; then
    cut=yes
  fi
  echo "$class $status $cut $bytes $elapsed"
  rm -rf "$tmp"
}

# Compares one answer line with what its class must return.
check_one() {
  local class status cut bytes
  read -r class status cut bytes _ <<<"$2"
  if [ "$status $cut" != "$(expected "$1")" ]; then
    echo "mem-load: $1 answered '$status $cut', expected '$(expected "$1")'" >&2
    return 1
  fi
  echo "  $1: $status, cut=$cut, $bytes bytes"
}

latency() {
  # Include only burst requests, with the dashboard workbook counted once.
  LC_ALL=C sort -k5,5n "$MEM_WORK/answers" | LC_ALL=C awk '
    $5 !~ /^[0-9]+[.][0-9]+$/ { exit 1 }
    { ms[NR] = 1000 * $5 }
    END {
      if (!NR || !(NR in ms)) exit 1
      median = (ms[int((NR+1)/2)] + ms[int(NR/2)+1]) / 2
      printf "  latency (%d requests): median=%.1f ms p95=%.1f ms p99=%.1f ms\n", \
        NR, median, ms[int((95*NR+99)/100)], ms[int((99*NR+99)/100)]
    }'
}

burst() {
  local before after line class count expect got failed=0
  before=$(sql "SELECT COALESCE(MAX(id), 0) FROM query_logs;")
  "$0" one dashx 1 >"$MEM_WORK/dashx" &
  local dashx_job=$!
  while read -r class count; do
    seq 1 "$count" | sed "s/^/$class /"
  done <<<"$MIX" | xargs -P 100 -L 1 "$0" one >"$MEM_WORK/answers"
  wait "$dashx_job"
  cat "$MEM_WORK/dashx" >>"$MEM_WORK/answers"

  while read -r class count; do
    expect=$(expected "$class")
    got=$(grep -c "^$class $expect " "$MEM_WORK/answers" || true)
    echo "  $class: $got of $count answered '$expect'"
    if [ "$got" -ne "$count" ]; then
      grep "^$class " "$MEM_WORK/answers" | grep -v "^$class $expect " | sort | uniq -c >&2
      failed=1
    fi
  done <<<"$MIX"
  got=$(grep -c "^dashx $(expected dashx) " "$MEM_WORK/answers" || true)
  echo "  dashx: $got of 1 answered '$(expected dashx)'"
  if [ "$got" -ne 1 ]; then
    grep "^dashx " "$MEM_WORK/answers" >&2
    failed=1
  fi

  # A cache hit never reaches the engine and leaves no log row.
  # shellcheck source=/dev/null
  . "$STATE"
  # Widget runs have a widget id; a value list has none, and is counted below.
  after=$(sql "SELECT COUNT(*) FROM query_logs WHERE id > $before AND widget_id IS NOT NULL;")
  local cached_logged truncated_logged cut_runs whole_runs
  cached_logged=$(sql "SELECT COUNT(*) FROM query_logs WHERE id > $before AND widget_id = $W_CACHED;")
  truncated_logged=$(sql "SELECT COUNT(*) FROM query_logs WHERE id > $before AND widget_id IS NOT NULL AND status = 'truncated';")
  echo "  reached the engine: $after; cache hits: $((20 - cached_logged)) of 20; logged as truncated: $truncated_logged"
  # 90 runs and CSV exports, 15 Excel exports of one card, 5 cards of the dashboard workbook.
  if [ "$cached_logged" -ne 0 ] || [ "$after" -ne 110 ]; then
    echo "mem-load: expected 110 engine runs and 20 cache hits" >&2
    failed=1
  fi

  # Both lists are kept by the cache, so the requests that arrive together
  # may all reach the engine, but at least one of each does and the others
  # may come from the cache. Counts are printed for the report.
  cut_runs=$(sql "SELECT COUNT(*) FROM query_logs WHERE id > $before AND widget_id IS NULL AND status = 'truncated';")
  whole_runs=$(sql "SELECT COUNT(*) FROM query_logs WHERE id > $before AND widget_id IS NULL AND status = 'ok';")
  echo "  value lists reached the engine: cut $cut_runs of 10, whole $whole_runs of 30"
  if [ "$cut_runs" -lt 1 ] || [ "$cut_runs" -gt 10 ] || [ "$whole_runs" -lt 1 ] || [ "$whole_runs" -gt 30 ]; then
    echo "mem-load: the value lists did not reach the engine as expected" >&2
    failed=1
  fi
  if [ "$failed" -eq 0 ]; then latency || return 1; fi
  return "$failed"
}

case "${1:-}" in
prepare) prepare ;;
burst) burst ;;
one) one "$2" "$3" ;;
*) echo "usage: mem-load.sh prepare | burst | one CLASS K" >&2 && exit 2 ;;
esac
