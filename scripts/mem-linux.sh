#!/usr/bin/env bash
# The official memory check: scripts/mem-check.sh inside the Docker image
# (Linux, glibc, the runtime image's environment), with the full query-path
# load against a throwaway MySQL container on a private network.
#
# The `memcheck` stage is the runtime stage plus curl, ps and sqlite3; the
# binary and its environment are the same ones the image ships.
#
# MALLOC_CASES picks the allocator settings to measure, each in a fresh
# server against the same database (default: arena2):
#   arena2   the image as shipped (MALLOC_ARENA_MAX=2, fixed mmap threshold)
#   dynamic  arena2 with MALLOC_MMAP_THRESHOLD_ removed: glibc raises the
#            threshold itself after a big free, which is what this case shows
#   glibc    MALLOC_ARENA_MAX removed: glibc's own default
#   trim     arena2 plus MALLOC_TRIM_THRESHOLD_=$TRIM_THRESHOLD
# Exit status is the worst case's: 1 if any is above the budget.
#
# MEM_PROJECT names the containers and the network, so two runs, or this and
# `just test-db`, do not collide. No port is published. BUDGET_MB and
# QUIET_SECONDS pass through to mem-check.sh.
set -euo pipefail

IMAGE="${IMAGE:-mijhar-memcheck}"
MEM_PROJECT="${MEM_PROJECT:-mijhar-mem}"
MALLOC_CASES="${MALLOC_CASES:-arena2}"
TRIM_THRESHOLD="${TRIM_THRESHOLD:-131072}"
MYSQL_IMAGE="${MYSQL_IMAGE:-mysql:8.4}"
net="$MEM_PROJECT-net"
db="$MEM_PROJECT-mysql"

cd "$(dirname "$0")/.."
began=$(date +%s)

if [ "$IMAGE" = "${MEM_RELEASE_IMAGE:-}" ]; then
  echo "mem-linux: choose a different IMAGE for the measurement tools" >&2
  exit 2
fi

if ! docker info >/dev/null 2>&1; then
  echo "mem-linux: Docker is not running" >&2
  exit 2
fi

cleanup() {
  docker rm -f "$db" >/dev/null 2>&1 || true
  docker network rm "$net" >/dev/null 2>&1 || true
}
trap cleanup EXIT
cleanup

if [ -n "${MEM_RELEASE_IMAGE:-}" ]; then
  docker build --target memcheck -t "$IMAGE" -f scripts/mem-release.Dockerfile \
    --build-arg MEM_RELEASE_IMAGE scripts
else
  docker build --target memcheck -t "$IMAGE" .
fi

# Passwords exist only in this run's environment and the containers'; `-e NAME`
# without a value forwards a variable without putting it on a command line.
password() { od -An -tx1 -N12 /dev/urandom | tr -d ' \n'; }
MYSQL_ROOT_PASSWORD=$(password)
MYSQL_PWD=$MYSQL_ROOT_PASSWORD
reader_password=$(password)
MEM_DB_URL="mysql://reader:${reader_password}@${db}:3306/memdb"
export MYSQL_ROOT_PASSWORD MYSQL_PWD MEM_DB_URL

docker network create "$net" >/dev/null
docker run -d --name "$db" --network "$net" --tmpfs /var/lib/mysql \
  -e MYSQL_ROOT_PASSWORD -e MYSQL_DATABASE=memdb "$MYSQL_IMAGE" >/dev/null

# TCP, not the socket: the image's init server listens on the socket only,
# so this passes once the real server is up.
echo "mem-linux: waiting for MySQL"
ready=0
for _ in $(seq 1 90); do
  if docker exec -e MYSQL_PWD "$db" mysqladmin ping -h 127.0.0.1 -uroot --silent >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
if [ "$ready" -ne 1 ]; then
  echo "mem-linux: MySQL did not start" >&2
  exit 2
fi

{
  cat scripts/mem-seed.sql
  echo "CREATE USER 'reader'@'%' IDENTIFIED BY '${reader_password}';"
  echo "GRANT SELECT ON memdb.* TO 'reader'@'%';"
} | docker exec -i -e MYSQL_PWD "$db" mysql -h 127.0.0.1 -uroot memdb
echo "mem-linux: MySQL ready, $(($(date +%s) - began))s since start"

results=()
status=0
for case_name in $MALLOC_CASES; do
  echo
  echo "=== case: $case_name ==="
  run=(docker run --rm --network "$net" -e MEM_DB_URL -e BUDGET_MB -e QUIET_SECONDS)
  case "$case_name" in
  arena2) run+=("$IMAGE") ;;
  dynamic) run+=(--entrypoint env "$IMAGE" -u MALLOC_MMAP_THRESHOLD_ /usr/local/bin/mem-check.sh) ;;
  glibc) run+=(--entrypoint env "$IMAGE" -u MALLOC_ARENA_MAX /usr/local/bin/mem-check.sh) ;;
  trim) run+=(-e "MALLOC_TRIM_THRESHOLD_=$TRIM_THRESHOLD" "$IMAGE") ;;
  *)
    echo "mem-linux: unknown case $case_name (arena2, dynamic, glibc, trim)" >&2
    exit 2
    ;;
  esac
  log=$(mktemp)
  code=0
  "${run[@]}" 2>&1 | tee "$log" || code=${PIPESTATUS[0]}
  out=$(cat "$log")
  rm -f "$log"
  if [ "$code" -eq 2 ]; then
    echo "mem-linux: case $case_name made no measurement" >&2
    exit 2
  fi
  if [ "$code" -gt "$status" ]; then status=$code; fi
  results+=("$case_name $(echo "$out" | sed -n 's/^result: //p') exit=$code")
done

echo
echo "=== summary (MB; judged after the quiet period) ==="
printf '%s\n' "${results[@]}"
echo "total run time: $(($(date +%s) - began))s"
exit "$status"
