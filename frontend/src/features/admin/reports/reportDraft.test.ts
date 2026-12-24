import { expect, test } from 'vitest';

import type { DashboardView, ReportSchedule, Widget } from '../../../api/types';
import { blankDraft, bodyFromReport, bodyOf, copiedFilters, daysFor, previewProblem, queryCards, saveProblem } from './reportDraft';

const widget = (id: number, chart_type: Widget['chart_type'], position: number, tab_id: number | null = null): Widget => ({
  id, dashboard_id: 11, tab_id, title: `w${String(id)}`, chart_type, body: null, visual_config: {} as Widget['visual_config'], position, width: 1, height: 1, col: null, row: null, project_id: 1,
});

const filter = (name: string, kind: 'date' | 'text', range_to?: string) => ({
  name, label: name, kind, multiple: false, allowed_values: [], ...(range_to === undefined ? {} : { range_to }),
});

const VIEW = {
  id: 11, folder_id: 5, title: 'مبيعات الشهر', description: '', filters: [filter('from', 'date', 'to'), filter('to', 'date'), filter('city', 'text')], tabs: [],
  widgets: [widget(3, 'table', 3), widget(1, 'kpi', 1), widget(2, 'text', 2), widget(4, 'bar', 4)],
} as unknown as DashboardView;

const DRAFT = { ...blankDraft(9, 11), name: 'أسبوعي' };

test('a new report is weekly on Sunday at eight, to the admin, under the dashboard\'s title', () => {
  expect(blankDraft(9, 11)).toMatchObject({ cadence: 'weekly', weekdays: [0], hour: 8, recipients: [9], hidden: [], paused: false });
});

test('the cards of a report are the query cards, in the board\'s order', () => {
  expect(queryCards(VIEW).map((card) => card.id)).toEqual([1, 3, 4]);
});

test('the body carries only the days of its cadence, and only cards and filters the dashboard still has', () => {
  const draft = { ...DRAFT, weekdays: [2], monthDay: 15, hidden: [4, 99], filters: { city: ['الرياض'], from: ['@day:7'], to: [''], gone: ['x'] } };
  expect(bodyOf(draft, VIEW)).toEqual({
    dashboard_id: 11, name: 'أسبوعي', cadence: 'weekly', weekdays: [2], month_day: null, hour: 8,
    filters: { city: ['الرياض'], from: ['@day:7'] }, hidden_widgets: [4], recipients: [9], paused: false,
  });
  expect(bodyOf({ ...draft, cadence: 'monthly' }, VIEW)).toMatchObject({ weekdays: [], month_day: 15 });
  expect(bodyOf({ ...draft, name: '  ' }, VIEW).name).toBe('مبيعات الشهر');
  expect(bodyOf({ ...draft, name: null }, VIEW).name).toBe('مبيعات الشهر');
});

test('a change of cadence keeps the days it can', () => {
  expect(daysFor('weekly', [2, 4])).toEqual([2]);
  expect(daysFor('weekly', [])).toEqual([0]);
  expect(daysFor('daily', [3])).toEqual([3]);
  expect(daysFor('monthly', [3])).toEqual([3]);
});

test('saving says what is missing, one thing at a time', () => {
  expect(saveProblem({ ...DRAFT, dashboardId: null }, undefined)).toBe('report.problem_dashboard');
  expect(saveProblem({ ...DRAFT, name: ' ' }, VIEW)).toBe('report.problem_name');
  expect(saveProblem({ ...DRAFT, cadence: 'daily', weekdays: [] }, VIEW)).toBe('report.problem_days');
  expect(saveProblem({ ...DRAFT, hidden: [1, 3, 4] }, VIEW)).toBe('report.problem_cards');
  expect(saveProblem({ ...DRAFT, recipients: [] }, VIEW)).toBe('report.problem_recipients');
  expect(saveProblem({ ...DRAFT, filters: { from: ['2026-12-09'], to: ['2026-12-01'] } }, VIEW)).toBe('period.reversed');
  // A name not written yet is the dashboard's title.
  expect(saveProblem({ ...DRAFT, name: null }, VIEW)).toBeNull();
  expect(saveProblem(DRAFT, VIEW)).toBeNull();
});

test('the preview needs a dashboard, a card and a day, and not a name or a recipient', () => {
  expect(previewProblem({ ...DRAFT, name: '', recipients: [] }, VIEW)).toBeNull();
  expect(previewProblem({ ...DRAFT, hidden: [1, 3, 4] }, VIEW)).toBe('report.preview_idle');
  expect(previewProblem({ ...DRAFT, weekdays: [] }, VIEW)).toBe('report.preview_idle');
  expect(previewProblem(DRAFT, undefined)).toBe('report.preview_choose');
});

const metric: Widget = {
  ...widget(5, 'kpi', 1, 2), shared_metric: true, project_id: null,
  visual_config: { x: null, y: ['net_sales'], money: [], click: 'off' },
};
const comparison: Widget = {
  ...widget(6, 'kpi', 1, 2),
  visual_config: {
    x: 'day', y: ['amount'], money: [], kpi_mode: 'series', click: 'off',
    period: { from: 'from', to: 'to', time_zone: 'UTC', coverage_start: '2024-01-01', coverage_end: '2025-01-01', comparison: 'previous' },
  },
};

test.each([metric, comparison])('a private card $id on another tab blocks the report even if hidden or paused', (card) => {
  const view = {
    ...VIEW, tabs: [{ id: 1, position: 0, name: 'Main' }, { id: 2, position: 1, name: 'Other' }],
    widgets: [widget(1, 'table', 1, 1), card],
  };
  for (const hidden of [[], [card.id]]) {
    for (const paused of [true, false]) {
      const draft = { ...DRAFT, hidden, paused };
      expect(previewProblem(draft, view)).toBe('report.preview_blocked');
      expect(saveProblem(draft, view)).toBe('editorLock.reportPrivate');
    }
  }
});

test('a dashboard that takes no report says so before the draft is asked for anything', () => {
  const view = { ...VIEW, widgets: [...VIEW.widgets, metric] };
  const reversed = { from: ['2026-12-09'], to: ['2026-12-01'] };
  for (const lacking of [{ name: ' ' }, { weekdays: [] }, { filters: reversed }, { recipients: [] }]) {
    expect(saveProblem({ ...DRAFT, ...lacking }, view)).toBe('editorLock.reportPrivate');
    expect(previewProblem({ ...DRAFT, ...lacking }, view)).toBe('report.preview_blocked');
  }
});

test('a linked filter blocks the report with no selection and also if its parent has disappeared', () => {
  const region = { ...filter('region', 'text'), values_query: { project_id: 1 } };
  const city = { ...filter('city', 'text'), values_query: { project_id: 1 }, depends_on: 'region' };
  for (const filters of [[region, city], [city]]) {
    const view = { ...VIEW, filters };
    expect(previewProblem(DRAFT, view)).toBe('report.preview_blocked');
    expect(saveProblem(DRAFT, view)).toBe('editorLock.reportLinked');
    expect(saveProblem({ ...DRAFT, paused: true, filters: { region: ['north'], city: ['a'] } }, view)).toBe('editorLock.reportLinked');
  }
  const independent = { ...VIEW, filters: [region, filter('city', 'text')] };
  expect(previewProblem(DRAFT, independent)).toBeNull();
  expect(saveProblem(DRAFT, independent)).toBeNull();
});

test('a multi-level pivot must be explicitly excluded and a flat pivot can stay in the email', () => {
  const visual = { x: 'region', col_col: 'channel', y: ['buyers'], money: [] };
  const flat = { ...widget(7, 'pivot', 1), visual_config: visual };
  const levels: Widget = {
    ...widget(8, 'pivot', 2),
    visual_config: { ...visual, click: 'off', pivot_levels: { children: ['city'], measures: [{ as: 'buyers', fn: 'distinct' }] } },
  };
  const view = { ...VIEW, widgets: [flat, levels] };
  expect(previewProblem(DRAFT, view)).toBe('report.preview_blocked');
  expect(saveProblem(DRAFT, view)).toBe('editorLock.reportPivot');
  expect(saveProblem({ ...DRAFT, paused: true }, view)).toBe('editorLock.reportPivot');
  const allowed = { ...DRAFT, hidden: [levels.id] };
  expect(previewProblem(allowed, view)).toBeNull();
  expect(saveProblem(allowed, view)).toBeNull();
  expect(bodyOf(allowed, view).hidden_widgets).toEqual([levels.id]);
  const empty = { ...DRAFT, hidden: [levels.id, flat.id] };
  expect(previewProblem(empty, view)).toBe('report.preview_idle');
  expect(saveProblem(empty, view)).toBe('report.problem_cards');
});

test('an ordinary series with a dashboard date range can still be scheduled', () => {
  const series: Widget = { ...widget(1, 'kpi', 1), visual_config: { x: 'day', y: ['amount'], money: [], kpi_mode: 'series' } };
  const view = { ...VIEW, widgets: [series] };
  const draft = { ...DRAFT, filters: { from: ['@day:7'], to: ['@day:1'] } };
  expect(previewProblem(draft, view)).toBeNull();
  expect(saveProblem(draft, view)).toBeNull();
});

test('filters copied from the board keep the dashboard\'s own, and a rolling period leaves the send day out', () => {
  expect(copiedFilters(VIEW, { from: ['@day:29'], to: ['@day:0'], city: ['جدة'], gone: ['x'] })).toEqual({ from: ['@day:30'], to: ['@day:1'], city: ['جدة'] });
  expect(copiedFilters(VIEW, {})).toEqual({});
});

test('a change from the list sends the saved report with that one change', () => {
  const saved: ReportSchedule = {
    id: 1, dashboard_id: 11, name: 'أسبوعي', cadence: 'weekly', weekdays: [0], month_day: null, hour: 8, filters: {}, hidden_widgets: [99],
    recipients: [{ user_id: 9, name: 'a', email: 'a@x', left: false }, { user_id: 7, name: 'b', email: 'b@x', left: true }], paused: false, next_run_at: null, last_run: null,
  };
  expect(bodyFromReport(saved, VIEW, { paused: true })).toMatchObject({ paused: true, recipients: [9, 7], hidden_widgets: [], name: 'أسبوعي' });
});

test('a change from the list never drops a filter the dashboard lost: the saved values go as they are', () => {
  const filters = { city: ['جدة'], country: ['SA'], from: [''] };
  const saved = { id: 1, dashboard_id: 11, name: 'r', cadence: 'weekly', weekdays: [0], month_day: null, hour: 8, filters, hidden_widgets: [], recipients: [], paused: false, next_run_at: null, last_run: null } as ReportSchedule;
  for (const change of [{ paused: true }, { paused: false }, { recipients: [9] }]) {
    expect(bodyFromReport(saved, VIEW, change).filters).toEqual(filters);
  }
});
