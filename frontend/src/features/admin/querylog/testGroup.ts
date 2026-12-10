import type { LogCard, LogGroup, LogRun } from '../../../api/queryLog';

// A card, a group and a run for the tests of the log: each test changes the figures it is about.

export const CARD: LogCard = {
  id: 31,
  title: 'Revenue',
  chart_type: 'line',
  dashboard_id: 9,
  dashboard_title: 'Month',
  folder_name: 'Retail',
  updated_at: '2026-12-01 08:00:00',
};

const DATABASE = { id: 1, name: 'sales', query_timeout_ms: 10_000 };

export const GROUP: LogGroup = {
  key: 'w31',
  source: null,
  card: CARD,
  project: DATABASE,
  runs: 20,
  failed: 0,
  errors: 0,
  timeouts: 0,
  truncated: 0,
  avg_ok_ms: 420,
  max_ms: 900,
  users: 2,
  sources: { dashboard: 20 },
  error_codes: {},
  last_run_at: '2026-12-07 09:00:00',
  last_ok_at: '2026-12-07 09:00:00',
  last_failure_at: null,
  last_timeout_at: null,
  streak: 0,
  streak_started_at: null,
  state: null,
  strip: [],
  matches_status: true,
};

export const RUN: LogRun = {
  id: 7,
  created_at: '2026-12-07 09:00:00',
  status: 'ok',
  error_code: null,
  source: 'dashboard',
  duration_ms: 270,
  row_count: 434,
  user: { id: 4, name: 'Sara', email: 'sara@x.com' },
  project: DATABASE,
  card: CARD,
};
