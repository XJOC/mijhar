import { expect, test } from 'vitest';

import { logQuery, type LogAround, type LogGroups, type LogPage, type LogRun, type RunTick } from './queryLog';

// The type check is the test here: it holds the shapes the server's own tests expect.
const run = {
  id: 1,
  created_at: '2026-12-10 09:00:00',
  status: 'timeout',
  error_code: 'query_timeout',
  source: 'dashboard',
  duration_ms: 10_000,
  row_count: 0,
  user: { id: 1, name: 'Sara', email: 'sara@x.com' },
  project: { id: 1, name: 'sales', query_timeout_ms: 10_000 },
  card: { id: 31, title: 'Revenue', chart_type: 'line', dashboard_id: 9, dashboard_title: 'Month', folder_name: 'Retail', updated_at: '2026-12-01 08:00:00' },
} satisfies LogRun;

test('a run of a deleted user or a public link has no user, and a browse has no card', () => {
  const page = {
    runs: [run, { ...run, id: 2, source: 'public', error_code: null, status: 'ok', user: null, card: null }],
    total: 2,
    next_cursor: null,
  } satisfies LogPage;
  expect(page.runs.map((entry) => entry.user === null)).toEqual([false, true]);
  const around = { key: 'w31', run, strip: [[1, '2026-12-10 09:00:00', 'timeout', 10_000]] } satisfies LogAround;
  expect(around.strip[0]?.[2]).toBe('timeout');
});

test('a group is a card, or a source of one database, and the menus count every value', () => {
  const figures = {
    project: run.project,
    runs: 2,
    failed: 1,
    errors: 0,
    timeouts: 1,
    truncated: 0,
    avg_ok_ms: 120,
    max_ms: 10_000,
    users: 1,
    sources: { dashboard: 2 },
    error_codes: { query_timeout: 1 },
    last_run_at: '2026-12-10 09:00:00',
    last_ok_at: null,
    last_failure_at: '2026-12-10 09:00:00',
    last_timeout_at: '2026-12-10 09:00:00',
    streak: 1,
    streak_started_at: '2026-12-10 09:00:00',
    state: null,
    strip: [[1, '2026-12-10 09:00:00', 'timeout', 10_000] satisfies RunTick],
    matches_status: true,
  };
  const answer = {
    groups: [
      { ...figures, key: 'w31', source: null, card: run.card, state: 'failing' },
      { ...figures, key: 'deleted:1', source: 'dashboard', card: null },
    ],
    facets: {
      status: { ok: 1, error: 0, timeout: 1, blocked: 0, truncated: 0 },
      source: { dashboard: 2, explorer: 0, editor: 0, export: 0, drill: 0, public: 0, schedule: 0, alert: 0, question: 0 },
      user: [{ id: 0, name: null, email: null, runs: 1 }],
      project: [{ id: 1, name: 'sales', runs: 2 }],
    },
  } satisfies LogGroups;
  expect(answer.groups.map((group) => group.card === null)).toEqual([false, true]);
});

test('a log request sends only what is set, and user 0 is a value', () => {
  expect(logQuery({})).toBe('');
  expect(logQuery({ period: '7d', status: '', user: 0 })).toBe('?period=7d&user=0');
  expect(logQuery({ group: 'explorer:2', sort: 'duration', cursor: '9.1700000000.4' })).toBe('?group=explorer%3A2&sort=duration&cursor=9.1700000000.4');
});
