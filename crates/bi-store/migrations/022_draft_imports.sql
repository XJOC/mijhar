-- Keep one receipt per imported dashboard, including while it is in the trash.
CREATE TABLE draft_imports (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    fingerprint TEXT NOT NULL CHECK (length(fingerprint) = 64),
    dashboard_id INTEGER NOT NULL UNIQUE REFERENCES dashboards_all(id) ON DELETE CASCADE,
    question_ids_json TEXT NOT NULL CHECK (json_array_length(question_ids_json) BETWEEN 1 AND 24),
    PRIMARY KEY (user_id, fingerprint)
);
