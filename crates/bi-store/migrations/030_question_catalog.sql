-- A model can outlive both its original question and the database. Neither
-- deletion may remove a marker that tells readers a card needs a metric.
CREATE TABLE catalog_models (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question_id INTEGER UNIQUE REFERENCES questions_all(id) ON DELETE SET NULL,
    project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
    revision INTEGER NOT NULL CHECK (revision > 0),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    definition_json TEXT NOT NULL CHECK (
        octet_length(definition_json) <= 65536 AND instr(definition_json, char(0)) = 0
        AND json_valid(definition_json) AND json_type(definition_json) = 'object'
        AND json_type(definition_json, '$.fields') IS 'array'
        AND json_array_length(definition_json, '$.fields') BETWEEN 1 AND 200
    ),
    CHECK (active = 0 OR (question_id IS NOT NULL AND project_id IS NOT NULL))
) STRICT;
CREATE INDEX idx_catalog_models_project ON catalog_models(project_id);

-- The destination owns the derived question. It cannot become a SQL source
-- or a widget by accidentally resolving its id in the regular questions view.
CREATE TABLE model_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    model_id INTEGER NOT NULL REFERENCES catalog_models(id) ON DELETE RESTRICT,
    folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 500 AND instr(name, char(0)) = 0),
    step_json TEXT NOT NULL CHECK (
        octet_length(step_json) <= 65536 AND instr(step_json, char(0)) = 0
        AND json_valid(step_json) AND json_type(step_json) = 'object'
    )
) STRICT;
CREATE INDEX idx_model_questions_model ON model_questions(model_id);
CREATE INDEX idx_model_questions_folder ON model_questions(folder_id);

CREATE TABLE catalog_metrics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    model_id INTEGER NOT NULL REFERENCES catalog_models(id) ON DELETE RESTRICT,
    revision INTEGER NOT NULL CHECK (revision > 0),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 500 AND instr(name, char(0)) = 0),
    formula_json TEXT NOT NULL CHECK (
        octet_length(formula_json) <= 65536 AND instr(formula_json, char(0)) = 0
        AND json_valid(formula_json) AND json_type(formula_json) = 'object'
    )
) STRICT;
CREATE INDEX idx_catalog_metrics_model ON catalog_metrics(model_id);

CREATE TABLE metric_uses (
    widget_id INTEGER PRIMARY KEY REFERENCES widgets(id) ON DELETE CASCADE,
    metric_id INTEGER NOT NULL REFERENCES catalog_metrics(id) ON DELETE RESTRICT,
    bindings_json TEXT NOT NULL CHECK (
        octet_length(bindings_json) <= 65536 AND instr(bindings_json, char(0)) = 0
        AND json_valid(bindings_json) AND json_type(bindings_json) = 'object'
    )
) STRICT, WITHOUT ROWID;
CREATE INDEX idx_metric_uses_metric ON metric_uses(metric_id);

-- Keep inactive definitions visible for review only while the original
-- saved question is live and still belongs to the same project.
CREATE VIEW catalog_live_models AS
SELECT m.* FROM catalog_models m
JOIN questions_all q ON q.id = m.question_id AND q.project_id = m.project_id
WHERE q.folder_id IS NOT NULL AND q.trashed_at IS NULL;

-- Read access and outstanding edit reviews must both expire, including
-- in an installation with no protected sources.
CREATE VIEW catalog_revision AS SELECT revision FROM field_state WHERE id = 1;
CREATE TRIGGER advance_catalog_revision INSTEAD OF INSERT ON catalog_revision
BEGIN
    UPDATE field_state SET revision = revision + 1 WHERE id = 1;
    SELECT RAISE(ABORT, 'access revision unavailable') WHERE changes() <> 1;
END;

CREATE TRIGGER catalog_model_add AFTER INSERT ON catalog_models
BEGIN
    INSERT INTO catalog_revision VALUES (NULL);
END;

CREATE TRIGGER catalog_model_edit AFTER UPDATE ON catalog_models
BEGIN
    INSERT INTO catalog_revision VALUES (NULL);
    -- Republishing a model cannot silently republish a withdrawn metric.
    UPDATE catalog_metrics SET active = 0, revision = revision + 1
    WHERE model_id = OLD.id AND active = 1 AND NEW.active = 0;
END;

CREATE TRIGGER catalog_model_remove AFTER DELETE ON catalog_models
BEGIN
    INSERT INTO catalog_revision VALUES (NULL);
END;

CREATE TRIGGER catalog_derived_add AFTER INSERT ON model_questions
BEGIN
    INSERT INTO catalog_revision VALUES (NULL);
END;

CREATE TRIGGER catalog_derived_edit AFTER UPDATE ON model_questions
BEGIN
    INSERT INTO catalog_revision VALUES (NULL);
END;

CREATE TRIGGER catalog_derived_remove AFTER DELETE ON model_questions
BEGIN
    INSERT INTO catalog_revision VALUES (NULL);
END;

CREATE TRIGGER catalog_metric_add AFTER INSERT ON catalog_metrics
BEGIN
    INSERT INTO catalog_revision VALUES (NULL);
END;

CREATE TRIGGER catalog_metric_edit AFTER UPDATE ON catalog_metrics
BEGIN
    INSERT INTO catalog_revision VALUES (NULL);
END;

CREATE TRIGGER catalog_metric_remove AFTER DELETE ON catalog_metrics
BEGIN
    INSERT INTO catalog_revision VALUES (NULL);
END;

CREATE TRIGGER catalog_use_add AFTER INSERT ON metric_uses
BEGIN
    INSERT INTO catalog_revision VALUES (NULL);
END;

CREATE TRIGGER catalog_use_edit AFTER UPDATE ON metric_uses
BEGIN
    INSERT INTO catalog_revision VALUES (NULL);
END;

CREATE TRIGGER catalog_use_remove AFTER DELETE ON metric_uses
BEGIN
    INSERT INTO catalog_revision VALUES (NULL);
END;

-- On an ordinary projection edit the resolver can still prove that some
-- outputs are independent. Never replace the approved stamps here.
CREATE TRIGGER catalog_source_edit AFTER UPDATE ON questions_all
WHEN EXISTS (SELECT 1 FROM catalog_models WHERE question_id = OLD.id)
 AND (NEW.folder_id IS NOT OLD.folder_id OR NEW.project_id <> OLD.project_id
      OR NEW.builder_json IS NOT OLD.builder_json OR NEW.sql_query <> OLD.sql_query
      OR NEW.rows_sql IS NOT OLD.rows_sql OR NEW.filters_json <> OLD.filters_json
      OR NEW.title <> OLD.title OR NEW.chart_type <> OLD.chart_type
      OR NEW.visual_config_json <> OLD.visual_config_json OR NEW.trashed_at IS NOT OLD.trashed_at)
BEGIN
    UPDATE catalog_models SET revision = revision + 1,
        -- Release the unique question id for a new publication in the other
        -- project. Existing consumers remain attached to the withdrawn model.
        question_id = CASE WHEN NEW.project_id <> OLD.project_id THEN NULL ELSE question_id END,
        active = CASE WHEN NEW.trashed_at IS NOT NULL OR NEW.folder_id IS NULL
                       OR NEW.project_id IS NOT project_id OR NEW.builder_json IS NULL
                       OR NEW.rows_sql IS NOT NULL OR NEW.sql_query = '' THEN 0 ELSE active END
    WHERE question_id = OLD.id;
END;

CREATE TRIGGER catalog_source_remove BEFORE DELETE ON questions_all
WHEN EXISTS (SELECT 1 FROM catalog_models WHERE question_id = OLD.id)
BEGIN
    UPDATE catalog_models SET active = 0, revision = revision + 1, question_id = NULL
    WHERE question_id = OLD.id;
END;

-- An unchanged schema is not proof that a replacement connection is the
-- database whose fields were approved.
CREATE TRIGGER catalog_project_change AFTER UPDATE ON projects
WHEN NEW.kind <> OLD.kind OR NEW.db_name <> OLD.db_name
  OR NEW.env_url_key IS NOT OLD.env_url_key OR NEW.db_host IS NOT OLD.db_host
  OR NEW.db_port IS NOT OLD.db_port OR NEW.db_user IS NOT OLD.db_user
  OR NEW.db_password_enc IS NOT OLD.db_password_enc OR NEW.is_active <> OLD.is_active
BEGIN
    UPDATE catalog_models SET active = 0, revision = revision + 1
    WHERE project_id = OLD.id AND question_id IS NOT NULL;
END;

-- A metric card has only a private, non-executable question. A stale card
-- editor or a save-as-question operation cannot detach the marker.
CREATE TRIGGER catalog_require_private_card BEFORE INSERT ON metric_uses
WHEN NOT EXISTS (
    SELECT 1 FROM widgets w JOIN questions_all q ON q.id = w.question_id
    JOIN catalog_metrics c ON c.id = NEW.metric_id
    JOIN catalog_live_models m ON m.id = c.model_id AND m.project_id = q.project_id
    WHERE w.id = NEW.widget_id AND q.folder_id IS NULL AND q.chart_type = 'kpi'
      AND q.sql_query = '' AND q.rows_sql IS NULL AND q.builder_json IS NULL
      AND c.active = 1 AND m.active = 1
)
BEGIN
    SELECT RAISE(ABORT, 'invalid metric card');
END;

CREATE TRIGGER catalog_keep_binding BEFORE DELETE ON metric_uses
WHEN EXISTS (SELECT 1 FROM widgets WHERE id = OLD.widget_id)
BEGIN
    SELECT RAISE(ABORT, 'metric card still exists');
END;

CREATE TRIGGER catalog_keep_widget BEFORE UPDATE OF widget_id ON metric_uses
WHEN NEW.widget_id <> OLD.widget_id
BEGIN
    SELECT RAISE(ABORT, 'cannot detach metric card');
END;

CREATE TRIGGER catalog_card_question AFTER UPDATE ON questions_all
WHEN EXISTS (SELECT 1 FROM widgets w JOIN metric_uses u ON u.widget_id = w.id
             WHERE w.question_id = OLD.id)
BEGIN
    SELECT RAISE(ABORT, 'cannot convert metric card')
    WHERE NEW.project_id <> OLD.project_id OR NEW.folder_id IS NOT NULL OR NEW.chart_type <> 'kpi'
       OR NEW.sql_query <> '' OR NEW.rows_sql IS NOT NULL OR NEW.builder_json IS NOT NULL;
    INSERT INTO catalog_revision VALUES (NULL);
END;

CREATE TRIGGER catalog_card_edit AFTER UPDATE ON widgets
WHEN EXISTS (SELECT 1 FROM metric_uses WHERE widget_id = OLD.id)
BEGIN
    SELECT RAISE(ABORT, 'cannot convert metric card') WHERE NEW.question_id IS NOT OLD.question_id;
    INSERT INTO catalog_revision VALUES (NULL);
END;

CREATE TRIGGER catalog_board_edit AFTER UPDATE ON dashboards_all
WHEN EXISTS (SELECT 1 FROM widgets w JOIN metric_uses u ON u.widget_id = w.id
             WHERE w.dashboard_id = OLD.id)
BEGIN
    INSERT INTO catalog_revision VALUES (NULL);
END;

CREATE TRIGGER catalog_tab_edit AFTER UPDATE ON dashboard_tabs
WHEN EXISTS (SELECT 1 FROM widgets w JOIN metric_uses u ON u.widget_id = w.id
             WHERE w.tab_id = OLD.id)
BEGIN
    INSERT INTO catalog_revision VALUES (NULL);
END;
