CREATE DATABASE projection_race CHARACTER SET utf8mb4;
USE projection_race;

CREATE TABLE sales_orders (
  id INT PRIMARY KEY,
  city VARCHAR(80),
  phone VARCHAR(60),
  amount INT,
  cost INT
) ENGINE=InnoDB;
INSERT INTO sales_orders (id, city, phone, amount, cost) VALUES
  (1, 'ألف', 'HIDDEN_PHONE_71', 100, 40),
  (2, 'ألف', 'HIDDEN_PHONE_71', 50, 20),
  (3, 'باء', 'HIDDEN_PHONE_71', 70, 35);

CREATE TABLE payroll (secret VARCHAR(80)) ENGINE=InnoDB;
INSERT INTO payroll (secret) VALUES ('HIDDEN_PAY_82');

-- Escape the wildcard in database-level grants to match only this schema.
CREATE USER 'projection_ddl'@'%' IDENTIFIED BY 'projection_ddl';
GRANT SELECT ON `projection\_race`.* TO 'reader'@'%';
GRANT SELECT, INSERT, CREATE, ALTER, DROP, INDEX, CREATE VIEW, SHOW VIEW, REFERENCES
  ON `projection\_race`.* TO 'projection_ddl'@'%';
