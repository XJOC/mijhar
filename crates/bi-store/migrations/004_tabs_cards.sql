-- تبويبات اللوحة، مرتبة بـposition ثم id
CREATE TABLE dashboard_tabs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dashboard_id INTEGER NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
    position INTEGER NOT NULL DEFAULT 0,
    UNIQUE (dashboard_id, name)
);

CREATE TABLE widgets_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dashboard_id INTEGER NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
    -- NULL = لوحة بلا تبويبات. حذف التبويب يحذف بطاقاته؛ نقلها قبله عمل المستودع.
    tab_id INTEGER REFERENCES dashboard_tabs(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    chart_type TEXT NOT NULL,
    sql_query TEXT NOT NULL,
    -- نص بطاقة النص أو العنوان، وNULL لغيرهما
    body TEXT,
    visual_config_json TEXT NOT NULL DEFAULT '{}',
    position INTEGER NOT NULL DEFAULT 0,
    width INTEGER NOT NULL DEFAULT 2 CHECK (width BETWEEN 1 AND 4),
    height INTEGER NOT NULL DEFAULT 2 CHECK (height BETWEEN 1 AND 3),
    project_id INTEGER REFERENCES projects(id) ON DELETE RESTRICT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    CHECK ((chart_type IN ('text', 'heading')) = (body IS NOT NULL)),
    CHECK (chart_type NOT IN ('text', 'heading') OR (sql_query = '' AND project_id IS NULL)),
    CHECK (chart_type <> 'text' OR length(body) BETWEEN 1 AND 5000),
    CHECK (chart_type <> 'heading'
           OR (length(body) BETWEEN 1 AND 120 AND instr(body, char(10)) = 0 AND width = 4 AND height = 1))
);
INSERT INTO widgets_new (id, dashboard_id, title, chart_type, sql_query, visual_config_json,
                         position, width, height, project_id, created_at, updated_at)
SELECT id, dashboard_id, title, chart_type, sql_query, visual_config_json,
       position, width, height, project_id, created_at, updated_at FROM widgets;
-- حذف الجدول القديم يفرّغ query_logs.widget_id (ON DELETE SET NULL)، فتُحفظ الروابط وتُعاد بعده.
CREATE TEMP TABLE log_widgets AS SELECT id, widget_id FROM query_logs WHERE widget_id IS NOT NULL;
DROP TABLE widgets;
ALTER TABLE widgets_new RENAME TO widgets;
UPDATE query_logs SET widget_id = (SELECT widget_id FROM log_widgets WHERE log_widgets.id = query_logs.id)
WHERE id IN (SELECT id FROM log_widgets);
DROP TABLE log_widgets;
CREATE INDEX idx_widgets_dashboard ON widgets(dashboard_id);
