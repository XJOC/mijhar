import { expect, test } from 'vitest';

import type { ReportLastRun, ReportSchedule } from '../../../api/types';
import { attentionCount, deliveryOf, filterReports, needsAttention, runInFlight, sortReports } from './reportStatus';

const NOW = new Date('2026-12-06T09:00:00Z');

const run = (status: ReportLastRun['status'], started_at = '2026-12-06 08:50:00'): ReportLastRun => ({
  id: 1, status, trigger: 'schedule', started_at, sent_count: 0, recipient_count: 3, error_code: null,
});

const report = (id: number, change: Partial<ReportSchedule> = {}): ReportSchedule => ({
  id, dashboard_id: 11, name: `r${String(id)}`, cadence: 'weekly', weekdays: [0], month_day: null, hour: 8, filters: {}, hidden_widgets: [],
  recipients: [], paused: false, next_run_at: '2026-12-13 05:00:00', last_run: null, ...change,
});

test('the delivery says what the last run came to', () => {
  expect(deliveryOf(null, NOW)).toBe('new');
  expect(deliveryOf(run('sent'), NOW)).toBe('sent');
  expect(deliveryOf(run('partial'), NOW)).toBe('partial');
  expect(deliveryOf(run('failed'), NOW)).toBe('failed');
  expect(deliveryOf(run('missed'), NOW)).toBe('missed');
  expect(deliveryOf(run('sending'), NOW)).toBe('sending');
  // One address refused: the server says `sent`, but it did not reach everyone.
  expect(deliveryOf({ ...run('sent'), error_code: 'smtp_recipient_rejected' }, NOW)).toBe('partial');
});

test('a run still sending after an hour never finished, and is not shown as in flight', () => {
  const old = run('sending', '2026-12-06 07:59:00');
  expect(deliveryOf(old, NOW)).toBe('unfinished');
  expect(runInFlight(old, NOW)).toBe(false);
  expect(runInFlight(run('sending'), NOW)).toBe(true);
  expect(runInFlight(null, NOW)).toBe(false);
});

test('what needs attention is a send that did not fully arrive', () => {
  for (const status of ['partial', 'failed', 'missed'] as const) {
    expect(needsAttention(report(1, { last_run: run(status) }), NOW)).toBe(true);
  }
  expect(needsAttention(report(1, { last_run: run('sent') }), NOW)).toBe(false);
  expect(needsAttention(report(1, { last_run: run('sending') }), NOW)).toBe(false);
  expect(needsAttention(report(1), NOW)).toBe(false);
});

test('the list is in the order of the next send, with the paused last', () => {
  const sorted = sortReports([
    report(1, { paused: true, next_run_at: '2026-12-07 05:00:00' }),
    report(2, { next_run_at: '2026-12-20 05:00:00' }),
    report(3, { next_run_at: '2026-12-08 05:00:00' }),
  ]);
  expect(sorted.map((item) => item.id)).toEqual([3, 2, 1]);
});

test('the filters keep what needs attention, or what is paused', () => {
  const list = [report(1, { last_run: run('failed') }), report(2, { paused: true }), report(3, { last_run: run('sent') })];
  expect(filterReports(list, 'all', NOW)).toHaveLength(3);
  expect(filterReports(list, 'attention', NOW).map((item) => item.id)).toEqual([1]);
  expect(filterReports(list, 'paused', NOW).map((item) => item.id)).toEqual([2]);
  expect(attentionCount(list, NOW)).toBe(1);
});
