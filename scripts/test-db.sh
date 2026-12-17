#!/usr/bin/env bash
# Runs the live tests of the engine and the server (crates/bi-engine and
# crates/bi-server, feature `live-db`) against MySQL 8 and MariaDB 11 in
# Docker, and the PostgreSQL ones against PostgreSQL 17, then removes the
# containers.
#
# Engine queries use the SELECT-only reader. Schema race tests use a
# separate account limited to projection_race for their setup and DDL.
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
POSTGRES_PORT="${POSTGRES_PORT:-33063}"
export MYSQL_PORT MARIADB_PORT POSTGRES_PORT

if ! docker info >/dev/null 2>&1; then
  echo "test-db: Docker is not running" >&2
  exit 2
fi

trap '"${COMPOSE[@]}" down -v >/dev/null 2>&1 || true' EXIT
"${COMPOSE[@]}" up -d --wait

# One row with a value in every type the engine converts, one row of NULLs,
# 1000 numbers to build long or slow queries from, related tables for the
# explorer, and a second database it must not show.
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

-- Related tables for the explorer. Notes hold `%` and `_`, which a search
-- must match literally.
CREATE TABLE customers (id INT PRIMARY KEY, name VARCHAR(100) NOT NULL);
INSERT INTO customers (id, name)
  SELECT n, CONCAT('عميل ', n) FROM numbers WHERE n <= 10;
CREATE TABLE orders (
  id INT PRIMARY KEY,
  customer_id INT NOT NULL,
  note VARCHAR(100) NULL,
  CONSTRAINT orders_customer FOREIGN KEY (customer_id) REFERENCES customers (id)
);
INSERT INTO orders (id, customer_id, note)
  SELECT n, n % 10 + 1,
         CASE WHEN n % 25 = 0 THEN '50% off'
              WHEN n % 20 = 0 THEN 'a_b'
              ELSE CONCAT('order ', n) END
  FROM numbers WHERE n <= 100;
CREATE VIEW customer_orders AS
  SELECT customer_id, COUNT(*) AS orders FROM orders GROUP BY customer_id;
CREATE TABLE `odd``name` (`odd``col` INT PRIMARY KEY);
INSERT INTO `odd``name` VALUES (1), (2);

CREATE USER 'reader'@'%' IDENTIFIED BY 'reader';
GRANT SELECT ON mijhar_test.* TO 'reader'@'%';

-- The reader may see this database too; the explorer must still not show it.
CREATE DATABASE other_db;
CREATE TABLE other_db.secret (id INT PRIMARY KEY);
GRANT SELECT ON other_db.* TO 'reader'@'%';
SQL
  cat scripts/test-projection.sql
}

# The client in the image would read the Arabic text as latin1 otherwise.
CLIENT_ARGS=(-uroot -proot --default-character-set=utf8mb4 mijhar_test)
seed | "${COMPOSE[@]}" exec -T mysql mysql "${CLIENT_ARGS[@]}"
seed | "${COMPOSE[@]}" exec -T mariadb mariadb "${CLIENT_ARGS[@]}"

# The same ideas as the MySQL seed, in PostgreSQL terms: the project's schema
# is `shop`, the reader may also see `other_schema` (the explorer must not
# show it), a table the reader may not select, and a writer role to prove the
# session itself is read-only.
seed_postgres() {
  cat <<'SQL'
CREATE SCHEMA shop;
CREATE SCHEMA other_schema;
CREATE TYPE shop.mood AS ENUM ('sad', 'happy');
CREATE TABLE shop.types (
  id int PRIMARY KEY,
  c_int2 smallint, c_int4 int, c_int8 bigint, c_num numeric(20, 4),
  c_f4 real, c_f8 double precision, c_bool boolean,
  c_varchar varchar(100), c_text text, c_char char(3),
  c_date date, c_ts timestamp, c_tstz timestamptz, c_time time,
  c_interval interval, c_uuid uuid, c_json json, c_jsonb jsonb,
  c_bytea bytea, c_ints int[], c_texts text[], c_enum shop.mood,
  c_inet inet, c_cidr cidr
);
INSERT INTO shop.types VALUES
  (1, -32768, -2147483648, 9223372036854775807, -1234567890123456.7891,
   0.1, 3.5, true, 'abc', 'مرحبا بالعالم', 'ab',
   '2024-02-29', '2024-05-06 07:08:09.5', '2024-05-06 07:08:09+03', '07:08:09',
   '1 year 2 mons 3 days 04:05:06.5', 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
   '{"a": [1, "ب"]}', '{"a": [1, "ب"]}', '\x00ff10',
   '{1,NULL,3}', '{plain,"a b",NULL,""}', 'happy', '10.0.0.1', '10.0.0.0/8'),
  (2, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
   NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);

CREATE TABLE shop.numbers (n int PRIMARY KEY);
INSERT INTO shop.numbers SELECT generate_series(1, 1000);

CREATE TABLE shop.customers (id int PRIMARY KEY, name varchar(100) NOT NULL);
INSERT INTO shop.customers SELECT n, 'عميل ' || n FROM shop.numbers WHERE n <= 10;
CREATE TABLE shop.orders (
  id int PRIMARY KEY,
  customer_id int NOT NULL,
  note varchar(100) NULL,
  CONSTRAINT orders_customer FOREIGN KEY (customer_id) REFERENCES shop.customers (id)
);
INSERT INTO shop.orders
  SELECT n, n % 10 + 1,
         CASE WHEN n % 25 = 0 THEN '50% off'
              WHEN n % 20 = 0 THEN 'a_b'
              ELSE 'order ' || n END
  FROM shop.numbers WHERE n <= 100;
CREATE VIEW shop.customer_orders AS
  SELECT customer_id, COUNT(*) AS orders FROM shop.orders GROUP BY customer_id;
CREATE TABLE shop."odd""name" ("odd""col" int PRIMARY KEY);
INSERT INTO shop."odd""name" VALUES (1), (2);
CREATE TABLE shop.hidden (id int PRIMARY KEY);
CREATE TABLE other_schema.secret (id int PRIMARY KEY);
ANALYZE;

CREATE ROLE reader LOGIN PASSWORD 'reader';
GRANT USAGE ON SCHEMA shop, other_schema TO reader;
GRANT SELECT ON ALL TABLES IN SCHEMA shop, other_schema TO reader;
REVOKE SELECT ON shop.hidden FROM reader;
CREATE ROLE writer LOGIN PASSWORD 'writer';
GRANT USAGE ON SCHEMA shop TO writer;
GRANT SELECT, INSERT ON shop.numbers TO writer;
SQL
}
seed_postgres | "${COMPOSE[@]}" exec -T postgres psql -v ON_ERROR_STOP=1 -q -U postgres -d mijhar_test

run_tests() {
  echo "test-db: $1"
  MIJHAR_TEST_URL="mysql://reader:reader@127.0.0.1:$2/mijhar_test" \
  MIJHAR_TEST_DDL_URL="mysql://projection_ddl:projection_ddl@127.0.0.1:$2/projection_race" \
    cargo test -p bi-engine -p bi-server \
    --features bi-engine/live-db,bi-server/live-db "${@:3}"
}

run_tests "MySQL 8" "$MYSQL_PORT" "$@"
run_tests "MariaDB 11" "$MARIADB_PORT" "$@"

# The PostgreSQL tests are their own feature: MIJHAR_TEST_URL names another
# kind of server here, so the MySQL live tests must not run against it.
echo "test-db: PostgreSQL 17"
MIJHAR_TEST_URL="postgres://reader:reader@127.0.0.1:$POSTGRES_PORT/mijhar_test" \
  cargo test -p bi-engine --features bi-engine/live-postgres "$@"
