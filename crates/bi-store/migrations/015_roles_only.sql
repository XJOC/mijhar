-- no-transaction
-- One role for each person, holding every permission. The admin is a role like
-- the others, marked `is_admin`; the two values of `users.role` and the grants
-- made to a person alone are gone.
--
-- `users` is a parent table (sessions, favorites, alerts and more point at it):
-- dropping it with foreign keys on would delete those rows or fail. So, as in
-- `014_split.sql`, this runs outside the sqlx transaction, turns the keys off,
-- works in its own transaction and turns them back on. The old table is never
-- renamed, since a rename would move the keys of the tables that point at it.
PRAGMA foreign_keys = OFF;
BEGIN IMMEDIATE;

ALTER TABLE roles ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1));
CREATE UNIQUE INDEX one_admin_role ON roles(is_admin) WHERE is_admin = 1;

CREATE TABLE user_roles (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
    PRIMARY KEY (user_id, role_id)
);
-- One role a person for now. Allowing more later is dropping this index.
CREATE UNIQUE INDEX one_role_per_user ON user_roles(user_id);

INSERT INTO roles (name, is_admin) VALUES ('مدير', 1);
INSERT INTO roles (name) VALUES ('مشاهد');

-- A person who is not an admin and holds a grant of their own gets a role of
-- their own, holding those grants and their role's. The name takes the id, so
-- two people never share one, and the person's part is cut to fit the 60
-- characters a name may have.
CREATE TEMP TABLE own_roles AS
SELECT u.id AS user_id,
       'صلاحيات '
           || rtrim(substr(COALESCE(NULLIF(trim(u.name), ''), u.email), 1, 49 - length(u.id)))
           || ' (' || u.id || ')' AS name
  FROM users u
 WHERE u.role <> 'admin'
   AND (EXISTS (SELECT 1 FROM folder_permissions f WHERE f.user_id = u.id)
        OR EXISTS (SELECT 1 FROM project_permissions p WHERE p.user_id = u.id));
INSERT INTO roles (name) SELECT name FROM temp.own_roles ORDER BY user_id;

-- Building comes from the role alone: a grant of one's own never gave it.
INSERT INTO role_folders (role_id, folder_id, can_build)
SELECT role_id, folder_id, MAX(can_build) FROM (
    SELECT r.id AS role_id, f.folder_id, 0 AS can_build
      FROM temp.own_roles o
      JOIN roles r ON r.name = o.name
      JOIN folder_permissions f ON f.user_id = o.user_id
    UNION ALL
    SELECT r.id, rf.folder_id, rf.can_build
      FROM temp.own_roles o
      JOIN roles r ON r.name = o.name
      JOIN users u ON u.id = o.user_id
      JOIN role_folders rf ON rf.role_id = u.role_id)
 GROUP BY role_id, folder_id;

INSERT INTO role_projects (role_id, project_id)
SELECT r.id, p.project_id
  FROM temp.own_roles o
  JOIN roles r ON r.name = o.name
  JOIN project_permissions p ON p.user_id = o.user_id
UNION
SELECT r.id, rp.project_id
  FROM temp.own_roles o
  JOIN roles r ON r.name = o.name
  JOIN users u ON u.id = o.user_id
  JOIN role_projects rp ON rp.role_id = u.role_id;

INSERT INTO user_roles (user_id, role_id)
SELECT u.id,
       CASE WHEN u.role = 'admin' THEN (SELECT id FROM roles WHERE is_admin = 1)
            ELSE COALESCE(
                (SELECT r.id FROM temp.own_roles o JOIN roles r ON r.name = o.name
                  WHERE o.user_id = u.id),
                u.role_id,
                (SELECT id FROM roles WHERE name = 'مشاهد'))
       END
  FROM users u;
DROP TABLE temp.own_roles;

CREATE TABLE users_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL DEFAULT '',
    oidc_issuer TEXT,
    oidc_sub TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    password_hash TEXT,
    UNIQUE (oidc_issuer, oidc_sub)
);
INSERT INTO users_new (id, email, name, oidc_issuer, oidc_sub, is_active, created_at,
                       updated_at, password_hash)
    SELECT id, email, name, oidc_issuer, oidc_sub, is_active, created_at,
           updated_at, password_hash FROM users;
-- The last id ever given moves along, so a deleted person's id is not reused.
DELETE FROM sqlite_sequence WHERE name = 'users_new';
INSERT INTO sqlite_sequence (name, seq)
    SELECT 'users_new', seq FROM sqlite_sequence WHERE name = 'users';
DROP TABLE users;
ALTER TABLE users_new RENAME TO users;
DROP TABLE folder_permissions;
DROP TABLE project_permissions;

-- Every read of a person goes through this: `role` is derived from the role
-- they hold and stored nowhere. A person without a role is not read at all.
CREATE VIEW user_accounts AS
SELECT u.*,
       r.id AS role_id,
       r.name AS role_name,
       CASE WHEN r.is_admin = 1 THEN 'admin' ELSE 'viewer' END AS role
  FROM users u
  JOIN user_roles ur ON ur.user_id = u.id
  JOIN roles r ON r.id = ur.role_id;

-- A key that points nowhere fails the check, and the whole change rolls back.
CREATE TEMP TABLE roles_check (broken INTEGER CHECK (broken = 0));
INSERT INTO roles_check SELECT COUNT(*) FROM pragma_foreign_key_check;
DROP TABLE temp.roles_check;
COMMIT;
PRAGMA foreign_keys = ON;
