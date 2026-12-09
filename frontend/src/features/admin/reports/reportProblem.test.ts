import { expect, test } from 'vitest';

import type { DashboardView, ReportDetail, ReportRun, Widget } from '../../../api/types';
import { codeMessage } from '../../../api/errors';
import { problemOf, runLine } from './reportProblem';

const NOW = new Date('2026-12-06T09:00:00Z');

const card = (id: number, title: string, project_id = 3) =>
  ({ id, dashboard_id: 11, tab_id: null, title, chart_type: 'kpi', position: id, width: 1, height: 1, project_id }) as unknown as Widget;

const VIEW = { id: 11, title: 'd', tabs: [], filters: [], widgets: [card(1, 'الإيرادات'), card(2, 'الطلبات', 4)] } as unknown as DashboardView;

const run = (change: Partial<ReportRun>): ReportRun => ({
  id: 7, status: 'sent', trigger: 'schedule', started_at: '2026-12-06 08:00:00', finished_at: null, sent_count: 3, recipient_count: 3,
  error_code: null, failed_widgets: [], rejected_user_ids: [], resolved_filters: {}, ...change,
});

const report = (latest: ReportRun | null): ReportDetail => ({
  id: 1, dashboard_id: 11, name: 'r', cadence: 'weekly', weekdays: [0], month_day: null, hour: 8, filters: {}, hidden_widgets: [],
  recipients: [{ user_id: 1, name: 'نورة', email: 'n@x', left: false }, { user_id: 2, name: 'فهد', email: 'f@x', left: true }],
  paused: false, next_run_at: null, last_run: latest, runs: latest === null ? [] : [latest],
});

const problem = (change: Partial<ReportRun>) => problemOf(report(run(change)), VIEW, NOW);

test('a send that fully arrived, one in flight, and no send at all have no problem', () => {
  expect(problem({})).toBeNull();
  expect(problem({ status: 'sending', started_at: '2026-12-06 08:59:00' })).toBeNull();
  expect(problemOf(report(null), VIEW, NOW)).toBeNull();
});

test('every card failing on the database offers the connection test and another send', () => {
  const found = problem({ status: 'failed', error_code: 'report_all_cards_failed', failed_widgets: [{ widget_id: 2, code: 'source_unavailable' }] });
  expect(found).toMatchObject({ tone: 'failed', fix: 'report.fix.database', testProjectId: 4, resend: true });
  expect(found?.causes).toContain(codeMessage('source_unavailable'));
});

test('a failed card in a sent report names it, and opens it and the message as it arrived', () => {
  const found = problem({ status: 'partial', failed_widgets: [{ widget_id: 1, code: 'query_timeout' }] });
  expect(found).toMatchObject({ tone: 'partial', openCard: { id: 1 }, arrivedRun: 7, resend: false });
  expect(found?.causes[0]).toContain('«الإيرادات»');
  expect(found?.causes[0]).toContain(codeMessage('query_timeout'));
});

test('a refused address offers to remove that person, and never one who already stopped it', () => {
  const found = problem({ status: 'sent', error_code: 'smtp_recipient_rejected', rejected_user_ids: [1, 2] });
  expect(found).toMatchObject({ tone: 'partial', remove: [{ id: 1, name: 'نورة' }] });
});

test('no recipient allowed to see it leads to the recipients, and a mail failure to another send', () => {
  expect(problem({ status: 'failed', error_code: 'recipient_forbidden', sent_count: 0 })).toMatchObject({ edit: 'report.change_recipients', resend: false, fix: 'report.fix.recipients' });
  expect(problem({ status: 'failed', error_code: 'smtp_unavailable' })).toMatchObject({ resend: true, fix: 'report.fix.mail' });
});

test('a missed send and one that never finished say so and offer a send', () => {
  expect(problem({ status: 'missed' })).toMatchObject({ heading: 'report.delivery.missed', resend: true });
  expect(problem({ status: 'sending', started_at: '2026-12-06 07:00:00' })).toMatchObject({ heading: 'report.delivery.unfinished', resend: true });
});

test('each run is told in one line: who it reached, what failed, and how it was started', () => {
  expect(runLine(run({}), VIEW)).toBe('وصل إلى 3 من 3');
  expect(runLine(run({ status: 'partial', trigger: 'manual', failed_widgets: [{ widget_id: 1, code: 'query_timeout' }] }), VIEW)).toBe('فشلت «الإيرادات»، ووصل إلى 3 من 3، يدوياً');
  expect(runLine(run({ sent_count: 2, rejected_user_ids: [1] }), VIEW)).toBe('وصل إلى 2 من 3، ورُفض عنوان واحد');
  expect(runLine(run({ status: 'failed', trigger: 'retry', error_code: 'smtp_unavailable', sent_count: 0 }), VIEW)).toBe(`${codeMessage('smtp_unavailable')}، إعادة محاولة`);
  expect(runLine(run({ sent_count: 0, recipient_count: 0 }), VIEW)).toBe('لم يبقَ من يستلمه');
});

test('a saved filter that is gone leads to the editor and offers no send that would fail the same way', () => {
  const found = problem({ status: 'failed', error_code: 'saved_filter_missing', sent_count: 0 });
  expect(found).toMatchObject({ tone: 'failed', edit: 'action.edit', resend: false, fix: null });
  expect(found?.causes).toEqual([codeMessage('saved_filter_missing')]);
});
