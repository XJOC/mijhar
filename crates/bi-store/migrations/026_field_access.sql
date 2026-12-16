-- Absence means legacy access, even for a project with no remaining grants.
CREATE TABLE field_sources (
    project_id INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    source_revision INTEGER NOT NULL CHECK (source_revision > 0),
    suspended INTEGER NOT NULL DEFAULT 0 CHECK (suspended IN (0, 1))
) STRICT, WITHOUT ROWID;

CREATE TRIGGER keep_field_source BEFORE DELETE ON field_sources
WHEN EXISTS (SELECT 1 FROM projects WHERE id = OLD.project_id)
BEGIN
    SELECT RAISE(ABORT, 'cannot remove a field source while its project exists');
END;

CREATE TRIGGER keep_field_source_project BEFORE UPDATE OF project_id ON field_sources
WHEN NEW.project_id <> OLD.project_id
BEGIN
    SELECT RAISE(ABORT, 'cannot move a field source');
END;

CREATE TABLE role_field_scopes (
    role_id INTEGER NOT NULL,
    project_id INTEGER NOT NULL REFERENCES field_sources(project_id),
    mode TEXT NOT NULL,
    selection_json TEXT,
    PRIMARY KEY (role_id, project_id),
    FOREIGN KEY (role_id, project_id) REFERENCES role_projects(role_id, project_id) ON DELETE CASCADE,
    CHECK (
        (mode = 'all' AND selection_json IS NULL) OR
        (mode = 'selected' AND selection_json IS NOT NULL
         AND octet_length(selection_json) <= 65536
         AND instr(selection_json, char(0)) = 0
         AND json_valid(selection_json)
         AND json_array_length(selection_json) BETWEEN 1 AND 64)
    )
) STRICT, WITHOUT ROWID;
CREATE INDEX idx_role_field_scopes_project ON role_field_scopes(project_id, role_id);

-- Either side of the grant can change first. Check the destination pair on key changes too.
CREATE TRIGGER selected_scope_insert BEFORE INSERT ON role_field_scopes
WHEN NEW.mode = 'selected' AND NOT EXISTS (
    SELECT 1 FROM role_projects
    WHERE role_id = NEW.role_id AND project_id = NEW.project_id AND builder_only = 1
)
BEGIN
    SELECT RAISE(ABORT, 'selected fields require a builder-only grant');
END;

CREATE TRIGGER selected_scope_update BEFORE UPDATE ON role_field_scopes
WHEN NEW.mode = 'selected' AND NOT EXISTS (
    SELECT 1 FROM role_projects
    WHERE role_id = NEW.role_id AND project_id = NEW.project_id AND builder_only = 1
)
BEGIN
    SELECT RAISE(ABORT, 'selected fields require a builder-only grant');
END;

-- REPLACE can cascade the old scope away or turn NULL into the SQL default
-- after BEFORE triggers run. Only an explicit builder-only level is safe.
CREATE TRIGGER sql_grant_insert BEFORE INSERT ON role_projects
WHEN NEW.builder_only IS NOT 1 AND EXISTS (
    SELECT 1 FROM role_field_scopes
    WHERE role_id = NEW.role_id AND project_id = NEW.project_id AND mode = 'selected'
)
BEGIN
    SELECT RAISE(ABORT, 'selected fields require a builder-only grant');
END;

CREATE TRIGGER sql_grant_update BEFORE UPDATE ON role_projects
WHEN NEW.builder_only IS NOT 1 AND EXISTS (
    SELECT 1 FROM role_field_scopes
    WHERE role_id = NEW.role_id AND project_id = NEW.project_id AND mode = 'selected'
)
BEGIN
    SELECT RAISE(ABORT, 'selected fields require a builder-only grant');
END;

CREATE TABLE field_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    revision INTEGER NOT NULL CHECK (revision >= 0)
) STRICT, WITHOUT ROWID;
INSERT INTO field_state (id, revision) VALUES (1, 0);

CREATE TRIGGER keep_field_state BEFORE DELETE ON field_state
BEGIN
    SELECT RAISE(ABORT, 'cannot remove the access revision');
END;
