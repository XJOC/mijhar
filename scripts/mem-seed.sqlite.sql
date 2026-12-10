-- The SQLite twin of scripts/mem-seed.sql: the same `big` table of 200,000
-- rows. Make the file with `sqlite3 mem.db < scripts/mem-seed.sqlite.sql` and
-- point MEM_DB_URL at it as sqlite:///absolute/path/mem.db with MEM_KIND=sqlite.
CREATE TABLE big (
  id INTEGER PRIMARY KEY,
  label TEXT NOT NULL,
  amount REAL NOT NULL
);

WITH RECURSIVE seq (n) AS (
  SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 200000
)
INSERT INTO big (id, label, amount)
  SELECT n, 'row-' || printf('%08d', n) || '-' || replace(hex(zeroblob(80)), '00', 'x'), n * 1.25
  FROM seq;
