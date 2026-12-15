-- The browser keeps the random review ID. Only digests and a retry receipt
-- survive in SQLite, never the proposed text or any source definition.
CREATE TABLE edit_reviews (
    id_hash TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    request_hash TEXT NOT NULL,
    state_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL DEFAULT (datetime('now', '+10 minutes')),
    applied INTEGER NOT NULL DEFAULT 0 CHECK (applied IN (0, 1))
);
CREATE INDEX idx_edit_reviews_session ON edit_reviews(session_id);
