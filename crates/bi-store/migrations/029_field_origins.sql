-- Only an explicit approval can establish the first proof for an existing source.
CREATE TABLE field_origins (
    project_id INTEGER PRIMARY KEY REFERENCES field_sources(project_id) ON DELETE CASCADE,
    tag BLOB NOT NULL CHECK (length(tag) = 28)
) STRICT, WITHOUT ROWID;
