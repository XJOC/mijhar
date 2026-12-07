#!/usr/bin/env bash
# Runs the live engine tests (crates/bi-engine, feature `live-db`) against
# MySQL 8 and MariaDB 11 in Docker, then removes both containers.
#
# The tests connect as `reader`, who may only SELECT, so a write that gets
# through must be refused by the server itself.
#
# Usage: scripts/test-db.sh [extra cargo test args]
set -euo pipefail

cd "$(dirname "$0")/.."

# The compose plugin when Docker has it, else the standalone binary.
if docker compose version >/dev/null 2>&1; then
  COMPOSE=(docker compose -f scripts/test-db.compose.yml)
else
  COMPOSE=(docker-compose -f scripts/test-db.compose.yml)
fi
MYSQL_PORT="${MYSQL_PORT:-33061}"
MARIADB_PORT="${MARIADB_PORT:-33062}"
export MYSQL_PORT MARIADB_PORT

if ! docker info >/dev/null 2>&1; then
  echo "test-db: Docker is not running" >&2
  exit 2
fi

trap '"${COMPOSE[@]}" down -v >/dev/null 2>&1 || true' EXIT
"${COMPOSE[@]}" up -d --wait

# One row with a value in every type the engine converts, one row of NULLs,
# and 1000 numbers to build long or slow queries from.
seed() {
  cat <<'SQL'
CREATE TABLE types (
  id INT PRIMARY KEY,
  c_int INT NULL,
  c_ubig BIGINT UNSIGNED NULL,
  c_dec DECIMAL(20, 4) NULL,
  c_double DOUBLE NULL,
  c_bool TINYINT(1) NULL,
  c_varchar VARCHAR(100) NULL,
  c_text TEXT NULL,
  c_date DATE NULL,
  c_datetime DATETIME NULL,
  c_ts TIMESTAMP NULL DEFAULT NULL,
  c_json JSON NULL,
  c_bit BIT(8) NULL
);
INSERT INTO types VALUES
  (1, -2147483648, 18446744073709551615, -1234567890123456.7891, 3.5, 1,
   'abc', 'مرحبا بالعالم', '2024-02-29', '2024-05-06 07:08:09',
   '2024-05-06 07:08:09', '{"a": [1, "ب"]}', b'10100101'),
  (2, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);

CREATE TABLE numbers (n INT PRIMARY KEY);
INSERT INTO numbers (n)
  SELECT a.d * 100 + b.d * 10 + c.d + 1
  FROM (SELECT 0 d UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3
        UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6
        UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) a,
       (SELECT 0 d UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3
        UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6
        UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) b,
       (SELECT 0 d UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3
        UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6
        UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) c;

CREATE USER 'reader'@'%' IDENTIFIED BY 'reader';
GRANT SELECT ON mijhar_test.* TO 'reader'@'%';
SQL
}

# The client in the image would read the Arabic text as latin1 otherwise.
CLIENT_ARGS=(-uroot -proot --default-character-set=utf8mb4 mijhar_test)
seed | "${COMPOSE[@]}" exec -T mysql mysql "${CLIENT_ARGS[@]}"
seed | "${COMPOSE[@]}" exec -T mariadb mariadb "${CLIENT_ARGS[@]}"

run_tests() {
  echo "test-db: $1"
  MIJHAR_TEST_URL="mysql://reader:reader@127.0.0.1:$2/mijhar_test" \
    cargo test -p bi-engine --features live-db "${@:3}"
}

run_tests "MySQL 8" "$MYSQL_PORT" "$@"
run_tests "MariaDB 11" "$MARIADB_PORT" "$@"
