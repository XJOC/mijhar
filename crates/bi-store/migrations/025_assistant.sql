-- The connector is a revocable capability of a browser session, never a login.
ALTER TABLE roles ADD COLUMN assistant_policy TEXT
    CHECK (assistant_policy IS NULL OR
        (length(assistant_policy) <= 16384 AND json_type(assistant_policy) = 'object'));
ALTER TABLE sessions ADD COLUMN assistant_hash TEXT;
ALTER TABLE sessions ADD COLUMN assistant_scope TEXT
    CHECK (assistant_scope IS NULL OR
        (length(assistant_scope) <= 1024 AND json_type(assistant_scope) = 'object'));
ALTER TABLE sessions ADD COLUMN assistant_until INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN assistant_window INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN assistant_calls INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN assistant_review TEXT;
ALTER TABLE sessions ADD COLUMN assistant_review_until INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX idx_assistant_hash ON sessions(assistant_hash) WHERE assistant_hash IS NOT NULL;

-- A replacement source can expose different data under the same names.
CREATE TRIGGER assistant_project_changed AFTER UPDATE ON projects BEGIN
    UPDATE roles SET assistant_policy = NULL
      WHERE json_extract(assistant_policy, '$.project_id') = OLD.id;
END;
CREATE TRIGGER assistant_project_removed AFTER DELETE ON projects BEGIN
    UPDATE roles SET assistant_policy = NULL
      WHERE json_extract(assistant_policy, '$.project_id') = OLD.id;
END;
CREATE TRIGGER assistant_folder_removed AFTER DELETE ON folders BEGIN
    UPDATE roles SET assistant_policy = NULL
      WHERE json_extract(assistant_policy, '$.folder_id') = OLD.id;
END;
CREATE TRIGGER assistant_role_changed AFTER UPDATE OF assistant_policy ON roles BEGIN
    UPDATE sessions SET assistant_hash = NULL, assistant_scope = NULL, assistant_review = NULL
      WHERE user_id IN (SELECT user_id FROM user_roles WHERE role_id = OLD.id);
END;
CREATE TRIGGER assistant_assignment_removed AFTER DELETE ON user_roles BEGIN
    UPDATE sessions SET assistant_hash = NULL, assistant_scope = NULL, assistant_review = NULL
      WHERE user_id = OLD.user_id;
END;
CREATE TRIGGER assistant_assignment_changed AFTER UPDATE ON user_roles BEGIN
    UPDATE sessions SET assistant_hash = NULL, assistant_scope = NULL, assistant_review = NULL
      WHERE user_id = OLD.user_id;
END;
