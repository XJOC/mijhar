-- The PostgreSQL twin of scripts/mem-seed.sql: the same `big` table of
-- 200,000 rows, in the schema `memdb` (the project's `db_name`).
CREATE SCHEMA memdb;

CREATE TABLE memdb.big (
  id int PRIMARY KEY,
  label varchar(100) NOT NULL,
  amount numeric(12, 2) NOT NULL
);

INSERT INTO memdb.big (id, label, amount)
  SELECT n, 'row-' || lpad(n::text, 8, '0') || '-' || repeat('x', 80), n * 1.25
  FROM generate_series(1, 200000) AS n;
