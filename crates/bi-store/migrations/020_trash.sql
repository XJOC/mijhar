-- The trash (plan 2.37). A dashboard or a saved question with `trashed_at` is
-- gone from every read: the two old names become views of the live rows, so a
-- query that says `dashboards` or `questions` cannot show a trashed one. The
-- tables are `dashboards_all` and `questions_all`; every write goes to them,
-- and only what needs the trash reads them.

-- 1 (the default of some SQLite builds) would leave the foreign keys and the
-- cards view on the old name, which is the view of live rows.
PRAGMA legacy_alter_table = 0;

ALTER TABLE dashboards ADD COLUMN trashed_at TEXT;
-- only a saved question goes to the trash
ALTER TABLE questions ADD COLUMN trashed_at TEXT CHECK (trashed_at IS NULL OR folder_id IS NOT NULL);

ALTER TABLE dashboards RENAME TO dashboards_all;
ALTER TABLE questions RENAME TO questions_all;

CREATE VIEW dashboards AS SELECT * FROM dashboards_all WHERE trashed_at IS NULL;
CREATE VIEW questions AS SELECT * FROM questions_all WHERE trashed_at IS NULL;
