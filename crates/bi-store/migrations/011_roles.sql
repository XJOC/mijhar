CREATE TABLE roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(trim(name)) BETWEEN 1 AND 60),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- منح المجلدات: الرؤية، ومعها البناء بـcan_build. المنحة تشمل ما تحت المجلد (القسم 7 البند 17).
CREATE TABLE role_folders (
    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    can_build INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (role_id, folder_id)
);

-- منح القواعد: تصفح الجداول وحده، كما في project_permissions. لا صف = لا تصفح.
CREATE TABLE role_projects (
    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, project_id)
);

ALTER TABLE users ADD COLUMN role_id INTEGER REFERENCES roles(id) ON DELETE RESTRICT
    CHECK (role = 'viewer' OR role_id IS NULL);
