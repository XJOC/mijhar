-- Changing a lock invalidates pending edits without revoking the response
-- to the channel write itself. Keep the sum in SQLite's signed integer range.
ALTER TABLE field_state ADD COLUMN lock_revision INTEGER NOT NULL DEFAULT 0
    CHECK (lock_revision >= 0 AND lock_revision <= 9223372036854775807 - revision);
ALTER TABLE field_state ADD COLUMN write_revision INTEGER
    GENERATED ALWAYS AS (revision + lock_revision) VIRTUAL;

-- A session can have an edit in flight even before field protection is enabled.
-- Keep initial provisioning without sessions or protected sources at revision zero.
CREATE VIEW field_lock_revision AS SELECT lock_revision FROM field_state WHERE id = 1;

CREATE TRIGGER advance_field_lock_revision INSTEAD OF INSERT ON field_lock_revision
WHEN EXISTS (SELECT 1 FROM sessions) OR EXISTS (SELECT 1 FROM field_sources)
BEGIN
    UPDATE field_state SET lock_revision = lock_revision + 1 WHERE id = 1;
    SELECT RAISE(ABORT, 'lock revision unavailable') WHERE changes() <> 1;
END;

CREATE TRIGGER field_link_add AFTER INSERT ON public_links
BEGIN
    INSERT INTO field_lock_revision VALUES (NULL);
END;

-- Protected content changes already advance the revision before revoking
-- blocked links. Parent deletion also owns its cascading lock removals.
CREATE TRIGGER field_link_remove AFTER DELETE ON public_links
WHEN NOT EXISTS (SELECT 1 FROM field_sources)
  OR (EXISTS (SELECT 1 FROM dashboards_all WHERE id = OLD.dashboard_id)
      AND NOT EXISTS (SELECT 1 FROM field_blocked_channels WHERE dashboard_id = OLD.dashboard_id))
BEGIN
    INSERT INTO field_lock_revision VALUES (NULL);
END;

CREATE TRIGGER field_link_move AFTER UPDATE OF dashboard_id ON public_links
WHEN NEW.dashboard_id <> OLD.dashboard_id
BEGIN
    INSERT INTO field_lock_revision VALUES (NULL);
END;

-- Paused channels still lock their targets. Runtime bookkeeping never moves a lock.
CREATE TRIGGER field_schedule_add AFTER INSERT ON report_schedules
BEGIN
    INSERT INTO field_lock_revision VALUES (NULL);
END;

CREATE TRIGGER field_schedule_remove AFTER DELETE ON report_schedules
WHEN NOT EXISTS (SELECT 1 FROM field_sources)
  OR EXISTS (SELECT 1 FROM dashboards_all WHERE id = OLD.dashboard_id)
BEGIN
    INSERT INTO field_lock_revision VALUES (NULL);
END;

CREATE TRIGGER field_schedule_move AFTER UPDATE OF dashboard_id ON report_schedules
WHEN NEW.dashboard_id <> OLD.dashboard_id
BEGIN
    INSERT INTO field_lock_revision VALUES (NULL);
END;

CREATE TRIGGER field_alert_add AFTER INSERT ON alerts
BEGIN
    INSERT INTO field_lock_revision VALUES (NULL);
END;

CREATE TRIGGER field_alert_remove AFTER DELETE ON alerts
WHEN NOT EXISTS (SELECT 1 FROM field_sources)
  OR EXISTS (SELECT 1 FROM widgets WHERE id = OLD.widget_id)
BEGIN
    INSERT INTO field_lock_revision VALUES (NULL);
END;

CREATE TRIGGER field_alert_move AFTER UPDATE OF widget_id ON alerts
WHEN NEW.widget_id <> OLD.widget_id
BEGIN
    INSERT INTO field_lock_revision VALUES (NULL);
END;

-- With protection enabled the widget triggers already cover all placements.
CREATE TRIGGER field_lock_move AFTER UPDATE OF dashboard_id, tab_id, question_id ON widgets
WHEN NOT EXISTS (SELECT 1 FROM field_sources)
 AND (NEW.dashboard_id <> OLD.dashboard_id OR NEW.tab_id IS NOT OLD.tab_id
      OR NEW.question_id IS NOT OLD.question_id)
 AND (EXISTS (SELECT 1 FROM alerts WHERE widget_id = NEW.id)
      OR ((NEW.dashboard_id <> OLD.dashboard_id OR NEW.question_id IS NOT OLD.question_id)
          AND EXISTS (SELECT 1 FROM public_links WHERE dashboard_id IN (OLD.dashboard_id, NEW.dashboard_id))))
BEGIN
    INSERT INTO field_lock_revision VALUES (NULL);
END;

-- A public placement also locks the shared question on its other boards.
CREATE TRIGGER field_public_placement_add AFTER INSERT ON widgets
WHEN NEW.question_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM field_sources)
 AND EXISTS (SELECT 1 FROM public_links WHERE dashboard_id = NEW.dashboard_id)
BEGIN
    INSERT INTO field_lock_revision VALUES (NULL);
END;

CREATE TRIGGER field_public_placement_remove AFTER DELETE ON widgets
WHEN OLD.question_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM field_sources)
 AND EXISTS (SELECT 1 FROM public_links WHERE dashboard_id = OLD.dashboard_id)
BEGIN
    INSERT INTO field_lock_revision VALUES (NULL);
END;
