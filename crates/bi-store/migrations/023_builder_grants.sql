-- Existing grants already include handwritten SQL. Only a deliberate role
-- change limits a database to browsing and structured builder questions.
ALTER TABLE role_projects ADD COLUMN builder_only INTEGER NOT NULL DEFAULT 0
    CHECK (builder_only IN (0, 1));
