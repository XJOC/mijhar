import { QueryClient } from '@tanstack/react-query';
import { afterEach, expect, test, vi } from 'vitest';

import type { AlertDetail, AlertEvent } from '../../../api/types';
import { blockOf, cardProject, rejectedPeople } from './ProblemBlock';

function detail(partial: Partial<AlertDetail>): AlertDetail {
  return {
    id: 1, widget_id: 1, card_title: 'c', dashboard_id: 100, filter_labels: {}, name: 'a', value: {}, op: 'gt', limit: '50', filters: {}, frequency: 'hourly', hour: null, repeat: 'once',
    recipients: [{ user_id: 1, name: 'بدر', email: 'b@x', left: false }, { user_id: 2, name: 'نورة', email: 'n@x', left: false }, { user_id: 3, name: 'سارة', email: 's@x', left: true }],
    paused: false, state: 'met', state_since: null, last_value: '57', last_checked_at: null, last_error_code: null, next_check_at: null, events: [],
    ...partial,
  };
}

const fired = (rejected: number[]): AlertEvent => ({ kind: 'fired', value: '57', error_code: null, manual: false, sent_count: 1, recipient_count: 2, rejected_user_ids: rejected, created_at: '2026-12-06 16:00:00' });

test('a failed check is the loud block, and says nobody will be told until it is fixed', () => {
  const block = blockOf(detail({ state: 'failed', last_error_code: 'alert_column_missing' }));
  expect(block).toMatchObject({ tone: 'failed', silent: true, fix: 'alert.fix_column' });
});

test('a cause the screen has words for gets its own fix, and any other is the connection', () => {
  expect(blockOf(detail({ state: 'failed', last_error_code: 'alert_value_empty' }))?.fix).toBe('alert.fix_empty');
  expect(blockOf(detail({ state: 'failed', last_error_code: 'unavailable' }))?.fix).toBe('alert.fix_connection');
});

test('a saved filter that is gone is fixed in the editor, not by testing the connection', () => {
  expect(blockOf(detail({ state: 'failed', last_error_code: 'saved_filter_missing' }))).toMatchObject({ fix: null, remedy: 'filters' });
});

test('a paused alert shows no problem: nothing is being checked', () => {
  expect(blockOf(detail({ state: 'failed', paused: true }))).toBeNull();
});

test('a message that did not fully arrive is the amber block, naming the people whose address was refused', () => {
  const alert = detail({ events: [fired([2])] });
  expect(blockOf(alert)).toMatchObject({ tone: 'partial', silent: false });
  expect(rejectedPeople(alert)).toEqual([{ id: 2, name: 'نورة' }]);
});

test('a refused address of someone who has since stopped the alert is not offered for removal', () => {
  expect(rejectedPeople(detail({ events: [fired([3])] }))).toEqual([]);
  expect(blockOf(detail({ events: [fired([3])] }))).toBeNull();
});

test('a healthy alert has no block, and the block leaves once the alert is no longer met', () => {
  expect(blockOf(detail({}))).toBeNull();
  expect(blockOf(detail({ state: 'ok', events: [fired([2])] }))).toBeNull();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test('the connection test goes to the project of the card, read from its dashboard when asked and not as an opening', async () => {
  const asked: string[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url);
    const widgets = [{ id: 40, chart_type: 'kpi', project_id: 3 }, { id: 41, chart_type: 'kpi', project_id: 7 }];
    return Promise.resolve(new Response(JSON.stringify({ widgets }), { headers: { 'content-type': 'application/json' } }));
  });
  expect(await cardProject(new QueryClient(), { widget_id: 41, dashboard_id: 100 })).toBe(7);
  expect(asked).toEqual(['/api/v1/dashboards/100?peek=1']);
});
