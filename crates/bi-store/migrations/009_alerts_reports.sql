-- Scheduled reports and alerts. Every time is UTC, written as `datetime('now')`;
-- the configured UTC offset only enters the computation of the next run.
-- The report tables are used by a later change; they live here because a
-- merged migration is never edited.
-- Users are deactivated, never deleted, so `user_id` and `created_by` have no ON DELETE.

CREATE TABLE report_schedules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dashboard_id INTEGER NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
    cadence TEXT NOT NULL CHECK (cadence IN ('daily', 'weekly', 'monthly')),
    -- Bit 0 is Sunday ... bit 6 is Saturday. daily: one day or more, weekly: exactly one, monthly: 0.
    weekdays INTEGER NOT NULL DEFAULT 0 CHECK (weekdays BETWEEN 0 AND 127),
    -- monthly only: 1 to 28, or -1 for the last day of the month.
    month_day INTEGER CHECK (month_day = -1 OR month_day BETWEEN 1 AND 28),
    hour INTEGER NOT NULL CHECK (hour BETWEEN 0 AND 23),
    -- Filter values by name, shaped like `filters` in a run; a date value may be relative.
    filters_json TEXT NOT NULL DEFAULT '{}',
    -- Ids of the excluded cards, so a card added later joins the report.
    hidden_widgets_json TEXT NOT NULL DEFAULT '[]',
    paused_at TEXT,
    -- NULL while paused.
    next_run_at TEXT,
    -- Retry after a failure worth retrying (connection or timeout): in 10 minutes, twice at most.
    retry_at TEXT,
    retry_attempt INTEGER NOT NULL DEFAULT 0 CHECK (retry_attempt BETWEEN 0 AND 2),
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_report_schedules_next ON report_schedules(next_run_at);

CREATE TABLE report_recipients (
    schedule_id INTEGER NOT NULL REFERENCES report_schedules(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id),
    -- When the recipient stopped it from the email.
    left_at TEXT,
    PRIMARY KEY (schedule_id, user_id)
) WITHOUT ROWID;

CREATE TABLE report_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    schedule_id INTEGER NOT NULL REFERENCES report_schedules(id) ON DELETE CASCADE,
    trigger TEXT NOT NULL CHECK (trigger IN ('schedule', 'manual', 'retry')),
    status TEXT NOT NULL CHECK (status IN ('sending', 'sent', 'partial', 'failed', 'missed')),
    error_code TEXT,
    -- [{ "widget_id": 5, "code": "query_timeout" }]
    failed_widgets_json TEXT NOT NULL DEFAULT '[]',
    rejected_user_ids_json TEXT NOT NULL DEFAULT '[]',
    sent_count INTEGER NOT NULL DEFAULT 0,
    recipient_count INTEGER NOT NULL DEFAULT 0,
    -- The dates computed for relative filters, so "how it arrived" can draw it again.
    resolved_filters_json TEXT NOT NULL DEFAULT '{}',
    started_at TEXT NOT NULL DEFAULT (datetime('now')),
    finished_at TEXT
);
CREATE INDEX idx_report_runs_schedule ON report_runs(schedule_id, started_at DESC);

CREATE TABLE alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    widget_id INTEGER NOT NULL REFERENCES widgets(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
    -- {} for a kpi, progress or gauge card, { "column": "revenue", "pick": "last" } for the others.
    value_json TEXT NOT NULL DEFAULT '{}',
    op TEXT NOT NULL CHECK (op IN ('gt', 'lt', 'rows')),
    -- A decimal number as text, NULL for rows.
    limit_text TEXT,
    filters_json TEXT NOT NULL DEFAULT '{}',
    frequency TEXT NOT NULL CHECK (frequency IN ('hourly', 'daily')),
    -- daily only.
    hour INTEGER CHECK (hour BETWEEN 0 AND 23),
    repeat TEXT NOT NULL DEFAULT 'once' CHECK (repeat IN ('once', 'daily')),
    state TEXT NOT NULL DEFAULT 'new' CHECK (state IN ('new', 'ok', 'met', 'failed')),
    state_since TEXT,
    last_value_text TEXT,
    last_checked_at TEXT,
    last_error_code TEXT,
    last_sent_at TEXT,
    paused_at TEXT,
    next_check_at TEXT,
    retry_at TEXT,
    retry_attempt INTEGER NOT NULL DEFAULT 0 CHECK (retry_attempt BETWEEN 0 AND 2),
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    CHECK ((op = 'rows') = (limit_text IS NULL)),
    CHECK ((frequency = 'daily') = (hour IS NOT NULL))
);
CREATE INDEX idx_alerts_next ON alerts(next_check_at);
CREATE INDEX idx_alerts_widget ON alerts(widget_id);

CREATE TABLE alert_recipients (
    alert_id INTEGER NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id),
    left_at TEXT,
    PRIMARY KEY (alert_id, user_id)
) WITHOUT ROWID;

CREATE TABLE alert_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    alert_id INTEGER NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('fired', 'reminded', 'recovered', 'failed', 'resumed')),
    value_text TEXT,
    error_code TEXT,
    manual INTEGER NOT NULL DEFAULT 0,
    sent_count INTEGER NOT NULL DEFAULT 0,
    recipient_count INTEGER NOT NULL DEFAULT 0,
    rejected_user_ids_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_alert_events_alert ON alert_events(alert_id, created_at DESC);
