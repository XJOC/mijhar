import { expect, test } from 'vitest';

import type { DashboardView, ReportSchedule, Widget } from '../../../api/types';
import { blankDraft, bodyFromReport, bodyOf, canPreview, copiedFilters, daysFor, goneFilters, queryCards, saveProblem } from './reportDraft';

const widget = (id: number, chart_type: Widget['chart_type'], position: number, tab_id: number | null = null): Widget => ({
  id, dashboard_id: 11, tab_id, title: `w${String(id)}`, chart_type, body: null, visual_config: {} as Widget['visual_config'], position, width: 1, height: 1, project_id: 1,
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
  expect(canPreview({ ...DRAFT, name: '', recipients: [] }, VIEW)).toBe(true);
  expect(canPreview({ ...DRAFT, hidden: [1, 3, 4] }, VIEW)).toBe(false);
  expect(canPreview({ ...DRAFT, weekdays: [] }, VIEW)).toBe(false);
  expect(canPreview(DRAFT, undefined)).toBe(false);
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

test('the filters the dashboard lost are named only when they hold a value', () => {
  expect(goneFilters(VIEW, { city: ['جدة'], country: ['SA'], region: [''], zone: [] })).toEqual(['country']);
  expect(goneFilters(VIEW, { city: ['جدة'] })).toEqual([]);
});
