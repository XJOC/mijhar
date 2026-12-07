-- Data for the memory check (scripts/mem-linux.sh), generated at run time so
-- nothing large sits in the repository.
--
-- `big` holds 200,000 rows of about 104 bytes each once encoded as JSON, so
-- the whole table (~20 MB) is cut at the project's max_bytes (8 MB), and the
-- first 8,000 rows come to about 0.85 MB, just under the 1 MB cache limit.
-- `amount` is there so a load that selects it reads DECIMAL cells, which the
-- engine writes as JSON strings; the sizes above count `id` and `label` only.
SET SESSION cte_max_recursion_depth = 200000;

CREATE TABLE big (
  id INT PRIMARY KEY,
  label VARCHAR(100) NOT NULL,
  amount DECIMAL(12,2) NOT NULL
);

INSERT INTO big (id, label, amount)
  WITH RECURSIVE seq (n) AS (
    SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 200000
  )
  SELECT n, CONCAT('row-', LPAD(n, 8, '0'), '-', REPEAT('x', 80)), n * 1.25 FROM seq;
