CREATE TABLE roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(trim(name)) BETWEEN 1 AND 60),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE role_projects (
    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    all_folders INTEGER NOT NULL DEFAULT 0,
    can_browse_tables INTEGER NOT NULL DEFAULT 0,
    -- البناء في كل مجلدات المشروع، ومنها ما يُنشأ لاحقاً
    can_build INTEGER NOT NULL DEFAULT 0 CHECK (can_build = 0 OR all_folders = 1),
    PRIMARY KEY (role_id, project_id)
);

CREATE TABLE role_folders (
    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    can_build INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (role_id, folder_id)
);

ALTER TABLE users ADD COLUMN role_id INTEGER REFERENCES roles(id) ON DELETE RESTRICT
    CHECK (role = 'viewer' OR role_id IS NULL);
