-- A review has no lifetime outside the browser session. The usual empty
-- session adds no index entry, and signing out removes all receipts with it.
ALTER TABLE sessions ADD COLUMN edit_reviews_json TEXT NOT NULL DEFAULT '[]'
    CHECK (json_type(edit_reviews_json) = 'array' AND json_array_length(edit_reviews_json) <= 16);

CREATE INDEX idx_sessions_edit_reviews ON sessions(json_array_length(edit_reviews_json))
    WHERE edit_reviews_json <> '[]';
