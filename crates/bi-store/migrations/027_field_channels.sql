-- Use the underlying rows so restoring an item cannot restore an old token.
CREATE VIEW field_filter_owners AS
SELECT id AS owner_id, 'dashboard' AS kind, filters_json FROM dashboards_all
UNION ALL
SELECT id, 'question', filters_json FROM questions_all;

-- json_each returns unquoted strings. Never pass a scalar or malformed
-- document to another JSON function, even if SQLite reorders predicates.
CREATE VIEW field_blocked_filters AS
SELECT owner_id, kind FROM field_filter_owners
WHERE CASE
    WHEN NOT json_valid(filters_json) OR instr(filters_json, char(0)) THEN 1
    WHEN json_type(filters_json) <> 'array' THEN 1
    ELSE EXISTS (
        SELECT 1 FROM json_each(filters_json) f
        WHERE CASE
            WHEN f.type <> 'object' THEN 1
            WHEN json_type(f.value, '$.name') IS NOT 'text'
              OR json_type(f.value, '$.label') IS NOT 'text'
              OR coalesce(json_extract(f.value, '$.kind'), '') NOT IN ('text', 'date', 'number')
              OR coalesce(json_type(f.value, '$.multiple'), '') NOT IN ('true', 'false')
              OR json_type(f.value, '$.allowed_values') IS NOT 'array' THEN 1
            WHEN coalesce(json_type(f.value, '$.values_query'), 'null') = 'null' THEN 0
            WHEN json_type(f.value, '$.values_query.project_id') IS NOT 'integer'
              OR json_type(f.value, '$.values_query.sql') IS NOT 'text' THEN 1
            ELSE NOT EXISTS (
                SELECT 1 FROM projects p
                WHERE p.id = json_extract(f.value, '$.values_query.project_id')
                  AND NOT EXISTS (SELECT 1 FROM field_sources s WHERE s.project_id = p.id)
            )
        END
    )
END;

-- One row per affected board, regardless of tab, private card or exclusion.
CREATE VIEW field_blocked_channels AS
SELECT d.id AS dashboard_id FROM dashboards_all d
WHERE EXISTS (SELECT 1 FROM field_sources) AND (
    EXISTS (SELECT 1 FROM field_blocked_filters f
            WHERE f.kind = 'dashboard' AND f.owner_id = d.id)
    OR EXISTS (
        SELECT 1 FROM widgets w LEFT JOIN questions_all q ON q.id = w.question_id
        WHERE w.dashboard_id = d.id AND w.question_id IS NOT NULL AND (
            q.id IS NULL
            OR EXISTS (SELECT 1 FROM field_sources s WHERE s.project_id = q.project_id)
            OR EXISTS (SELECT 1 FROM field_blocked_filters f
                       WHERE f.kind = 'question' AND f.owner_id = w.question_id)
        )
    )
);

CREATE INDEX idx_report_schedules_dashboard ON report_schedules(dashboard_id);

-- DELETE on the view is shared by activation, edits and upgrades from 026.
CREATE TRIGGER stop_field_channels INSTEAD OF DELETE ON field_blocked_channels
BEGIN
    DELETE FROM public_links WHERE dashboard_id = OLD.dashboard_id;
    UPDATE report_schedules SET paused_at = coalesce(paused_at, datetime('now')),
        next_run_at = NULL, retry_at = NULL, retry_attempt = 0, updated_at = datetime('now')
    WHERE dashboard_id = OLD.dashboard_id AND
        (paused_at IS NULL OR next_run_at IS NOT NULL OR retry_at IS NOT NULL OR retry_attempt <> 0);
    UPDATE alerts SET paused_at = coalesce(paused_at, datetime('now')),
        next_check_at = NULL, retry_at = NULL, retry_attempt = 0, updated_at = datetime('now')
    WHERE widget_id IN (SELECT id FROM widgets WHERE dashboard_id = OLD.dashboard_id) AND
        (paused_at IS NULL OR next_check_at IS NOT NULL OR retry_at IS NOT NULL OR retry_attempt <> 0);
    -- A skipped write must fail the parent edit just like a constraint error.
    SELECT RAISE(ABORT, 'channel revocation incomplete')
    WHERE EXISTS (SELECT 1 FROM public_links WHERE dashboard_id = OLD.dashboard_id)
       OR EXISTS (SELECT 1 FROM report_schedules WHERE dashboard_id = OLD.dashboard_id
                  AND (paused_at IS NULL OR next_run_at IS NOT NULL OR retry_at IS NOT NULL OR retry_attempt <> 0))
       OR EXISTS (SELECT 1 FROM alerts a JOIN widgets w ON w.id = a.widget_id
                  WHERE w.dashboard_id = OLD.dashboard_id
                  AND (a.paused_at IS NULL OR a.next_check_at IS NOT NULL OR a.retry_at IS NOT NULL OR a.retry_attempt <> 0));
END;

DELETE FROM field_blocked_channels;

-- Empty provisioning has no pending content or sessions to invalidate.
CREATE TRIGGER field_source_activation AFTER INSERT ON field_sources
WHEN EXISTS (SELECT 1 FROM sessions) OR EXISTS (SELECT 1 FROM questions_all)
  OR EXISTS (SELECT 1 FROM dashboards_all) OR EXISTS (SELECT 1 FROM role_projects WHERE project_id = NEW.project_id)
BEGIN
    UPDATE field_state SET revision = revision + 1 WHERE id = 1;
    SELECT RAISE(ABORT, 'access revision unavailable') WHERE changes() <> 1;
    DELETE FROM field_blocked_channels;
END;

-- projects::update already advances the revision for a connection rotation
-- (suspension and generation increment together). projects::delete owns cascades.
CREATE TRIGGER field_source_change AFTER UPDATE ON field_sources
WHEN (NEW.suspended <> OLD.suspended OR NEW.source_revision <> OLD.source_revision)
 AND NOT (NEW.suspended = 1 AND NEW.source_revision = OLD.source_revision + 1)
BEGIN
    UPDATE field_state SET revision = revision + 1 WHERE id = 1;
    SELECT RAISE(ABORT, 'access revision unavailable') WHERE changes() <> 1;
END;

CREATE TRIGGER field_scope_add AFTER INSERT ON role_field_scopes
WHEN EXISTS (SELECT 1 FROM sessions) OR EXISTS (SELECT 1 FROM questions_all)
  OR EXISTS (SELECT 1 FROM dashboards_all)
BEGIN
    UPDATE field_state SET revision = revision + 1 WHERE id = 1;
    SELECT RAISE(ABORT, 'access revision unavailable') WHERE changes() <> 1;
END;

CREATE TRIGGER field_scope_change AFTER UPDATE ON role_field_scopes
WHEN NEW.mode <> OLD.mode OR NEW.selection_json IS NOT OLD.selection_json
  OR NEW.role_id <> OLD.role_id OR NEW.project_id <> OLD.project_id
BEGIN
    UPDATE field_state SET revision = revision + 1 WHERE id = 1;
    SELECT RAISE(ABORT, 'access revision unavailable') WHERE changes() <> 1;
END;

CREATE TRIGGER field_scope_remove AFTER DELETE ON role_field_scopes
WHEN EXISTS (SELECT 1 FROM projects WHERE id = OLD.project_id)
 AND EXISTS (SELECT 1 FROM roles WHERE id = OLD.role_id)
BEGIN
    UPDATE field_state SET revision = revision + 1 WHERE id = 1;
    SELECT RAISE(ABORT, 'access revision unavailable') WHERE changes() <> 1;
END;

CREATE TRIGGER field_question_insert AFTER INSERT ON questions_all
WHEN EXISTS (SELECT 1 FROM field_sources)
BEGIN
    UPDATE field_state SET revision = revision + 1 WHERE id = 1;
    SELECT RAISE(ABORT, 'access revision unavailable') WHERE changes() <> 1;
    DELETE FROM field_blocked_channels
    WHERE dashboard_id IN (SELECT dashboard_id FROM widgets WHERE question_id = NEW.id);
END;

CREATE TRIGGER field_question_update AFTER UPDATE ON questions_all
WHEN EXISTS (SELECT 1 FROM field_sources)
 AND (NEW.folder_id IS NOT OLD.folder_id
      OR NEW.project_id IS NOT OLD.project_id
      OR NEW.title IS NOT OLD.title
      OR NEW.chart_type IS NOT OLD.chart_type
      OR NEW.sql_query IS NOT OLD.sql_query
      OR NEW.rows_sql IS NOT OLD.rows_sql
      OR NEW.visual_config_json IS NOT OLD.visual_config_json
      OR NEW.filters_json IS NOT OLD.filters_json
      OR NEW.builder_json IS NOT OLD.builder_json
      OR NEW.trashed_at IS NOT OLD.trashed_at)
BEGIN
    UPDATE field_state SET revision = revision + 1 WHERE id = 1;
    SELECT RAISE(ABORT, 'access revision unavailable') WHERE changes() <> 1;
    DELETE FROM field_blocked_channels
    WHERE dashboard_id IN (SELECT dashboard_id FROM widgets WHERE question_id = NEW.id);
END;

CREATE TRIGGER field_question_delete AFTER DELETE ON questions_all
WHEN EXISTS (SELECT 1 FROM field_sources)
BEGIN
    UPDATE field_state SET revision = revision + 1 WHERE id = 1;
    SELECT RAISE(ABORT, 'access revision unavailable') WHERE changes() <> 1;
END;

CREATE TRIGGER field_dashboard_insert AFTER INSERT ON dashboards_all
WHEN EXISTS (SELECT 1 FROM field_sources)
BEGIN
    UPDATE field_state SET revision = revision + 1 WHERE id = 1;
    SELECT RAISE(ABORT, 'access revision unavailable') WHERE changes() <> 1;
    DELETE FROM field_blocked_channels
    WHERE dashboard_id = NEW.id;
END;

CREATE TRIGGER field_dashboard_update AFTER UPDATE ON dashboards_all
WHEN EXISTS (SELECT 1 FROM field_sources)
 AND (NEW.folder_id IS NOT OLD.folder_id
      OR NEW.title IS NOT OLD.title
      OR NEW.description IS NOT OLD.description
      OR NEW.filters_json IS NOT OLD.filters_json
      OR NEW.layout IS NOT OLD.layout
      OR NEW.trashed_at IS NOT OLD.trashed_at)
BEGIN
    UPDATE field_state SET revision = revision + 1 WHERE id = 1;
    SELECT RAISE(ABORT, 'access revision unavailable') WHERE changes() <> 1;
    DELETE FROM field_blocked_channels
    WHERE dashboard_id = NEW.id;
END;

CREATE TRIGGER field_dashboard_delete AFTER DELETE ON dashboards_all
WHEN EXISTS (SELECT 1 FROM field_sources)
BEGIN
    UPDATE field_state SET revision = revision + 1 WHERE id = 1;
    SELECT RAISE(ABORT, 'access revision unavailable') WHERE changes() <> 1;
END;

CREATE TRIGGER field_widget_insert AFTER INSERT ON widgets
WHEN EXISTS (SELECT 1 FROM field_sources)
BEGIN
    UPDATE field_state SET revision = revision + 1 WHERE id = 1;
    SELECT RAISE(ABORT, 'access revision unavailable') WHERE changes() <> 1;
    DELETE FROM field_blocked_channels
    WHERE dashboard_id = NEW.dashboard_id;
END;

CREATE TRIGGER field_widget_update AFTER UPDATE ON widgets
WHEN EXISTS (SELECT 1 FROM field_sources)
 AND (NEW.dashboard_id IS NOT OLD.dashboard_id
      OR NEW.tab_id IS NOT OLD.tab_id
      OR NEW.question_id IS NOT OLD.question_id
      OR NEW.position IS NOT OLD.position
      OR NEW.width IS NOT OLD.width
      OR NEW.height IS NOT OLD.height
      OR NEW.text_kind IS NOT OLD.text_kind
      OR NEW.body IS NOT OLD.body
      OR NEW.grid_col IS NOT OLD.grid_col
      OR NEW.grid_row IS NOT OLD.grid_row)
BEGIN
    UPDATE field_state SET revision = revision + 1 WHERE id = 1;
    SELECT RAISE(ABORT, 'access revision unavailable') WHERE changes() <> 1;
    DELETE FROM field_blocked_channels
    WHERE dashboard_id = NEW.dashboard_id;
END;

CREATE TRIGGER field_widget_delete AFTER DELETE ON widgets
WHEN EXISTS (SELECT 1 FROM field_sources)
BEGIN
    UPDATE field_state SET revision = revision + 1 WHERE id = 1;
    SELECT RAISE(ABORT, 'access revision unavailable') WHERE changes() <> 1;
END;

CREATE TRIGGER field_tab_insert AFTER INSERT ON dashboard_tabs
WHEN EXISTS (SELECT 1 FROM field_sources)
BEGIN
    UPDATE field_state SET revision = revision + 1 WHERE id = 1;
    SELECT RAISE(ABORT, 'access revision unavailable') WHERE changes() <> 1;
END;

CREATE TRIGGER field_tab_update AFTER UPDATE ON dashboard_tabs
WHEN EXISTS (SELECT 1 FROM field_sources)
 AND (NEW.dashboard_id IS NOT OLD.dashboard_id
      OR NEW.name IS NOT OLD.name
      OR NEW.position IS NOT OLD.position)
BEGIN
    UPDATE field_state SET revision = revision + 1 WHERE id = 1;
    SELECT RAISE(ABORT, 'access revision unavailable') WHERE changes() <> 1;
END;

CREATE TRIGGER field_tab_delete AFTER DELETE ON dashboard_tabs
WHEN EXISTS (SELECT 1 FROM field_sources)
BEGIN
    UPDATE field_state SET revision = revision + 1 WHERE id = 1;
    SELECT RAISE(ABORT, 'access revision unavailable') WHERE changes() <> 1;
END;

-- A protection change invalidates the selection even when the role still
-- qualifies for a new one. Match the policy's source, not every role grant.
CREATE VIEW field_assistant_links AS
SELECT r.id AS role_id, f.project_id,
       f.suspended = 0 AND f.source_revision > 0 AND
       (r.is_admin = 1 OR EXISTS (
           SELECT 1 FROM role_field_scopes sc
           JOIN role_projects rp USING (role_id, project_id)
           WHERE sc.role_id = r.id AND sc.project_id = f.project_id
             AND sc.mode = 'all' AND sc.selection_json IS NULL AND rp.builder_only = 0
       )) AS eligible
FROM roles r JOIN field_sources f
  ON f.project_id = CASE WHEN json_valid(r.assistant_policy)
                         THEN json_extract(r.assistant_policy, '$.project_id') END;

-- UPDATE OF assistant_policy runs assistant_role_changed from 025 even
-- when the policy is retained. A skipped write must abort the parent edit.
CREATE TRIGGER field_assistant_revoke INSTEAD OF DELETE ON field_assistant_links
BEGIN
    UPDATE roles SET assistant_policy = CASE WHEN OLD.eligible THEN assistant_policy END
    WHERE id = OLD.role_id;
    SELECT RAISE(ABORT, 'assistant revocation incomplete')
    WHERE changes() <> 1 OR EXISTS (
        SELECT 1 FROM user_roles u JOIN sessions s ON s.user_id = u.user_id
        WHERE u.role_id = OLD.role_id AND (s.assistant_hash IS NOT NULL
          OR s.assistant_scope IS NOT NULL OR s.assistant_review IS NOT NULL)
    );
END;

-- A pre-existing protected source has no trustworthy selection history.
DELETE FROM field_assistant_links;

CREATE TRIGGER field_assistant_activation AFTER INSERT ON field_sources
BEGIN
    DELETE FROM field_assistant_links WHERE project_id = NEW.project_id;
END;

-- Connection rotation owns its revision increment but must still revoke.
CREATE TRIGGER field_assistant_source AFTER UPDATE ON field_sources
WHEN NEW.suspended <> OLD.suspended OR NEW.source_revision <> OLD.source_revision
BEGIN
    DELETE FROM field_assistant_links WHERE project_id = NEW.project_id;
END;

CREATE TRIGGER field_assistant_scope_remove AFTER DELETE ON role_field_scopes
WHEN EXISTS (SELECT 1 FROM projects WHERE id = OLD.project_id)
BEGIN
    DELETE FROM field_assistant_links WHERE role_id = OLD.role_id AND project_id = OLD.project_id;
END;

CREATE TRIGGER field_assistant_scope_change AFTER UPDATE ON role_field_scopes
WHEN NEW.mode <> OLD.mode OR NEW.selection_json IS NOT OLD.selection_json
  OR NEW.role_id <> OLD.role_id OR NEW.project_id <> OLD.project_id
BEGIN
    DELETE FROM field_assistant_links
    WHERE (role_id = OLD.role_id AND project_id = OLD.project_id)
       OR (role_id = NEW.role_id AND project_id = NEW.project_id);
END;

-- A SQL downgrade can leave an 'all' scope in place. The grant trigger in
-- 025 clears the session but does not remove the now-ineligible policy.
CREATE TRIGGER field_assistant_sql_loss AFTER UPDATE OF builder_only ON role_projects
WHEN NEW.builder_only = 1 AND OLD.builder_only = 0
BEGIN
    DELETE FROM field_assistant_links
    WHERE role_id = OLD.role_id AND project_id = OLD.project_id AND NOT eligible;
END;
