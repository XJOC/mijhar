-- The organization's logos and the indexes of the query log (plan 2.30). The
-- identity's texts are rows of `app_settings` and need no migration.

CREATE TABLE brand_logos (
    slot TEXT PRIMARY KEY CHECK (slot IN ('light', 'dark')),
    mime TEXT NOT NULL CHECK (mime IN ('image/svg+xml', 'image/png', 'image/webp')),
    bytes BLOB NOT NULL CHECK (length(bytes) BETWEEN 1 AND 524288),
    width INTEGER NOT NULL CHECK (width > 0),
    height INTEGER NOT NULL CHECK (height > 0),
    -- SHA-256 in hex, to break the browser cache when the file changes.
    hash TEXT NOT NULL CHECK (length(hash) = 64),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_query_logs_widget ON query_logs(widget_id, created_at);
CREATE INDEX idx_query_logs_user ON query_logs(user_id, created_at);
CREATE INDEX idx_query_logs_project ON query_logs(project_id, created_at);
