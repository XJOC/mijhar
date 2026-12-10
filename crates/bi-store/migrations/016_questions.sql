-- no-transaction
-- A query card's content moves to `questions`, so one question can sit on
-- several dashboards. `widgets` keeps the place of a card, and the text of a
-- text or heading card.
--
-- `widgets` is a parent table (alerts and query logs point at it): dropping it
-- with foreign keys on would delete the alerts (CASCADE) and clear
-- `query_logs.widget_id`. So, as in `014_split.sql`, this runs outside the
-- sqlx transaction, turns the keys off, works in its own transaction and turns
-- them back on. Cards keep their ids.
PRAGMA foreign_keys = OFF;
BEGIN IMMEDIATE;

CREATE TABLE questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    -- NULL = a private question of one card; otherwise a question saved in
    -- the folder
    folder_id INTEGER REFERENCES folders(id) ON DELETE RESTRICT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
    title TEXT NOT NULL,
    chart_type TEXT NOT NULL CHECK (chart_type NOT IN ('text', 'heading')),
    sql_query TEXT NOT NULL,
    builder_json TEXT,
    rows_sql TEXT CHECK (rows_sql IS NULL OR length(trim(rows_sql)) > 0),
    visual_config_json TEXT NOT NULL DEFAULT '{}',
    -- the shape of dashboards.filters_json, and '[]' for a private question
    filters_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_questions_folder ON questions(folder_id);

INSERT INTO questions (id, project_id, title, chart_type, sql_query, builder_json, rows_sql,
                       visual_config_json, created_at, updated_at)
    SELECT id, project_id, title, chart_type, sql_query, builder_json, rows_sql,
           visual_config_json, created_at, updated_at
      FROM widgets WHERE chart_type NOT IN ('text', 'heading');

CREATE TABLE widgets_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dashboard_id INTEGER NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
    tab_id INTEGER REFERENCES dashboard_tabs(id) ON DELETE CASCADE,
    question_id INTEGER REFERENCES questions(id) ON DELETE RESTRICT,
    text_kind TEXT CHECK (text_kind IN ('text', 'heading')),
    body TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    width INTEGER NOT NULL DEFAULT 2 CHECK (width BETWEEN 1 AND 4),
    height INTEGER NOT NULL DEFAULT 2 CHECK (height BETWEEN 1 AND 3),
    grid_col INTEGER CHECK (grid_col BETWEEN 1 AND 4),
    grid_row INTEGER CHECK (grid_row BETWEEN 1 AND 10000),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    CHECK ((question_id IS NULL) = (text_kind IS NOT NULL)),
    CHECK ((text_kind IS NULL) = (body IS NULL)),
    CHECK (text_kind IS NOT 'text' OR length(body) BETWEEN 1 AND 5000),
    CHECK (text_kind IS NOT 'heading'
           OR (length(body) BETWEEN 1 AND 120 AND instr(body, char(10)) = 0 AND width = 4 AND height = 1))
);
INSERT INTO widgets_new (id, dashboard_id, tab_id, question_id, text_kind, body, position, width,
                         height, grid_col, grid_row, created_at, updated_at)
    SELECT id, dashboard_id, tab_id,
           CASE WHEN chart_type IN ('text', 'heading') THEN NULL ELSE id END,
           CASE WHEN chart_type IN ('text', 'heading') THEN chart_type END,
           body, position, width, height, grid_col, grid_row, created_at, updated_at
      FROM widgets;
-- The last card id ever given moves along, so a deleted card's id is not
-- reused.
DELETE FROM sqlite_sequence WHERE name = 'widgets_new';
INSERT INTO sqlite_sequence (name, seq)
    SELECT 'widgets_new', seq FROM sqlite_sequence WHERE name = 'widgets';
DROP TABLE widgets;
ALTER TABLE widgets_new RENAME TO widgets;
CREATE INDEX idx_widgets_dashboard ON widgets(dashboard_id);
CREATE INDEX idx_widgets_question ON widgets(question_id);

-- A card as every reader takes it, with the columns the old `widgets` had.
-- For reads only. A later migration that rebuilds either table drops this view
-- and the trigger first, then creates them again.
CREATE VIEW cards AS
SELECT w.id, w.dashboard_id, w.tab_id,
       COALESCE(q.title, '') AS title,
       COALESCE(w.text_kind, q.chart_type) AS chart_type,
       COALESCE(q.sql_query, '') AS sql_query,
       w.body,
       COALESCE(q.visual_config_json, '{"x":null,"y":[]}') AS visual_config_json,
       q.rows_sql, w.position, w.width, w.height, w.grid_col, w.grid_row, q.project_id,
       q.builder_json,
       CASE WHEN q.folder_id IS NOT NULL THEN q.id END AS saved_question_id,
       q.folder_id AS saved_folder_id,
       w.created_at,
       MAX(w.updated_at, COALESCE(q.updated_at, w.updated_at)) AS updated_at
  FROM widgets w LEFT JOIN questions q ON q.id = w.question_id;

-- A private question goes with its card, also when the card goes with its
-- dashboard or tab.
CREATE TRIGGER drop_private_question AFTER DELETE ON widgets
WHEN old.question_id IS NOT NULL
BEGIN
    DELETE FROM questions WHERE id = old.question_id AND folder_id IS NULL;
END;

-- A key that points nowhere fails the check, and the whole change rolls back.
CREATE TEMP TABLE questions_check (broken INTEGER CHECK (broken = 0));
INSERT INTO questions_check SELECT COUNT(*) FROM pragma_foreign_key_check;
DROP TABLE temp.questions_check;
COMMIT;
PRAGMA foreign_keys = ON;
