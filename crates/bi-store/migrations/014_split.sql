-- no-transaction
-- A project is now content only: a root folder, with folders nested under it
-- and dashboards in them. A database (a `projects` row) is its own thing, and
-- each query card names the one it reads.
--
-- `folders` is a parent table: dropping it with foreign keys on would delete
-- the grants under it (CASCADE) or fail (RESTRICT). So this runs outside the
-- sqlx transaction, turns the keys off, works in its own transaction and turns
-- them back on. The old table is never renamed, since a rename would move the
-- keys of the tables that point at it. Folders keep their ids, so dashboards,
-- folder grants and role grants stay where they were.
PRAGMA foreign_keys = OFF;
BEGIN IMMEDIATE;

-- A query card with no database of its own read its dashboard's project. The
-- folders still say which one that is, so it is written down now.
UPDATE widgets
   SET project_id = (SELECT f.project_id FROM dashboards d
                       JOIN folders f ON f.id = d.folder_id
                      WHERE d.id = widgets.dashboard_id)
 WHERE project_id IS NULL AND chart_type NOT IN ('text', 'heading');

-- A folder grant counted only beside a grant on its project. One without it
-- opened nothing, and must not start to now that it stands alone.
DELETE FROM folder_permissions
 WHERE NOT EXISTS (SELECT 1 FROM folders f
                     JOIN project_permissions p ON p.project_id = f.project_id
                    WHERE f.id = folder_permissions.folder_id
                      AND p.user_id = folder_permissions.user_id);

CREATE TABLE folders_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    -- NULL = a project (a root folder)
    parent_id INTEGER REFERENCES folders(id) ON DELETE RESTRICT,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO folders_new (id, name, sort_order, created_at)
    SELECT id, name, sort_order, created_at FROM folders;
-- The last id ever given moves along, so a deleted folder's id is not reused
-- and the new roots come after it.
DELETE FROM sqlite_sequence WHERE name = 'folders_new';
INSERT INTO sqlite_sequence (name, seq)
    SELECT 'folders_new', seq FROM sqlite_sequence WHERE name = 'folders';

-- One root, named as the project, for each project that has folders.
CREATE TEMP TABLE project_roots AS
    SELECT p.id AS project_id,
           COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'folders_new'), 0)
               + ROW_NUMBER() OVER (ORDER BY p.id) AS folder_id
      FROM projects p
     WHERE EXISTS (SELECT 1 FROM folders f WHERE f.project_id = p.id);
INSERT INTO folders_new (id, name, created_at)
    SELECT r.folder_id, p.name, p.created_at
      FROM temp.project_roots r JOIN projects p ON p.id = r.project_id;
UPDATE folders_new
   SET parent_id = (SELECT r.folder_id FROM folders f
                      JOIN temp.project_roots r ON r.project_id = f.project_id
                     WHERE f.id = folders_new.id)
 WHERE id IN (SELECT id FROM folders);

-- "All folders" of a project is a grant on its root.
INSERT OR IGNORE INTO folder_permissions (user_id, folder_id)
    SELECT p.user_id, r.folder_id
      FROM project_permissions p
      JOIN temp.project_roots r ON r.project_id = p.project_id
     WHERE p.all_folders = 1;

-- A grant on a database now means browsing its tables, and nothing else. The
-- other rows only let folder grants count.
CREATE TABLE project_permissions_new (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, project_id)
);
INSERT INTO project_permissions_new (user_id, project_id)
    SELECT user_id, project_id FROM project_permissions WHERE can_browse_tables = 1;
DROP TABLE project_permissions;
ALTER TABLE project_permissions_new RENAME TO project_permissions;

DROP TABLE folders;
ALTER TABLE folders_new RENAME TO folders;
CREATE INDEX idx_folders_parent ON folders(parent_id, sort_order);
DROP TABLE temp.project_roots;

-- A key that points nowhere fails the check, and the whole change rolls back.
CREATE TEMP TABLE split_check (broken INTEGER CHECK (broken = 0));
INSERT INTO split_check SELECT COUNT(*) FROM pragma_foreign_key_check;
DROP TABLE temp.split_check;
COMMIT;
PRAGMA foreign_keys = ON;
