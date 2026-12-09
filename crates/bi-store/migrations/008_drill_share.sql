-- Source of a card's rows when a mark is clicked. NULL = no rows, and a click only filters the board.
ALTER TABLE widgets ADD COLUMN rows_sql TEXT CHECK (rows_sql IS NULL OR length(trim(rows_sql)) > 0);

-- A public link to a dashboard. The token itself is never stored: token_hash is its SHA-256 in
-- hex, as a session id is.
CREATE TABLE public_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dashboard_id INTEGER NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64),
    -- Fixed filter values by name, shaped like `filters` in run.
    filters_json TEXT NOT NULL DEFAULT '{}',
    -- Users are deactivated, never deleted, so no copy of the name is kept here.
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    -- Written at most once every 10 minutes, so opening the page does not write every time.
    last_opened_at TEXT
);
CREATE INDEX idx_public_links_dashboard ON public_links(dashboard_id);

-- The list of sources leaves the CHECK: it lives in enum QuerySource alone, so a new source
-- needs no migration. No table points at query_logs, so rebuilding it leaves foreign keys alone.
CREATE TABLE query_logs_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    widget_id INTEGER REFERENCES widgets(id) ON DELETE SET NULL,
    source TEXT NOT NULL,
    duration_ms INTEGER NOT NULL,
    row_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL CHECK (status IN ('ok', 'error', 'timeout', 'blocked', 'truncated')),
    error_code TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- The counter of the old table may stand above its largest row (the cleanup deletes the oldest),
-- and dropping the table drops the counter. Seeding it keeps a deleted number from coming back.
INSERT INTO sqlite_sequence (name, seq)
    SELECT 'query_logs_new', seq FROM sqlite_sequence WHERE name = 'query_logs';
INSERT INTO query_logs_new SELECT id, user_id, project_id, widget_id, source, duration_ms,
                                  row_count, status, error_code, created_at FROM query_logs;
DROP TABLE query_logs;
ALTER TABLE query_logs_new RENAME TO query_logs;
CREATE INDEX idx_query_logs_created ON query_logs(created_at DESC);
