-- Favorites, recent views and organization-wide settings.

CREATE TABLE favorites (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    dashboard_id INTEGER NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, dashboard_id)
);

-- The last 8 per user: a write deletes what is past the limit in its own transaction.
CREATE TABLE recent_views (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('dashboard', 'table')),
    -- A dashboard: its id as text. A table: "<project_id>/<table>".
    target TEXT NOT NULL CHECK (length(target) BETWEEN 1 AND 200),
    viewed_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, kind, target)
);
CREATE INDEX idx_recent_views_user ON recent_views(user_id, viewed_at DESC);

-- The allowed keys are an enum in the code, not a CHECK.
CREATE TABLE app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
INSERT INTO app_settings (key, value) VALUES ('board_layout', 'seamed');
