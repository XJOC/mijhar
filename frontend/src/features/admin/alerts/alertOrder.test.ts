import { expect, test } from 'vitest';

import type { Alert } from '../../../api/types';
import { alertCounts, closeness, distance, filterAlerts, sortAlerts } from './alertOrder';

function alert(partial: Partial<Alert> & { id: number }): Alert {
  return {
    widget_id: 1, card_title: 'c', dashboard_id: 100, filter_labels: {}, name: `a${String(partial.id)}`, value: {}, op: 'gt', limit: '50', filters: {}, frequency: 'hourly', hour: null, repeat: 'once',
    recipients: [], paused: false, state: 'ok', state_since: null, last_value: '10', last_checked_at: null, last_error_code: null, next_check_at: null,
    ...partial,
  };
}

test('alerts come in the order of their state: failed, met, ok, new, paused last', () => {
  const sorted = sortAlerts([
    alert({ id: 1, paused: true, state: 'met' }),
    alert({ id: 2, state: 'new' }),
    alert({ id: 3, state: 'ok' }),
    alert({ id: 4, state: 'met' }),
    alert({ id: 5, state: 'failed', last_value: null }),
  ]);
  expect(sorted.map((item) => item.id)).toEqual([5, 4, 3, 2, 1]);
});

test('within a state the number nearest its limit comes first', () => {
  const sorted = sortAlerts([
    alert({ id: 1, last_value: '10' }),
    alert({ id: 2, last_value: '48' }),
    alert({ id: 3, op: 'lt', limit: '100', last_value: '90' }),
    alert({ id: 4, op: 'lt', limit: '100', last_value: '400' }),
  ]);
  // Nearness: 100/90 = 1.11 (id 3), 48/50 = .96 (id 2), 100/400 = .25 (id 4), 10/50 = .2 (id 1).
  expect(sorted.map((item) => item.id)).toEqual([3, 2, 4, 1]);
});

test('closeness is how near the number is to crossing, and a missing number is the furthest', () => {
  expect(closeness(alert({ id: 1, last_value: '25', limit: '50' }))).toBeCloseTo(0.5);
  expect(closeness(alert({ id: 1, op: 'lt', last_value: '80', limit: '40' }))).toBeCloseTo(0.5);
  expect(closeness(alert({ id: 1, last_value: null }))).toBe(-Infinity);
  expect(closeness(alert({ id: 1, op: 'rows', limit: null, last_value: '3' }))).toBe(-Infinity);
  expect(closeness(alert({ id: 1, last_value: '0', limit: '50' }))).toBe(0);
});

test('ties keep the name order', () => {
  const sorted = sortAlerts([alert({ id: 1, name: 'ب' }), alert({ id: 2, name: 'أ' })]);
  expect(sorted.map((item) => item.name)).toEqual(['أ', 'ب']);
});

test('the filters and their counts follow the state, and a paused alert is only counted as paused', () => {
  const alerts = [alert({ id: 1, state: 'met' }), alert({ id: 2, state: 'failed' }), alert({ id: 3, state: 'met', paused: true }), alert({ id: 4 })];
  expect(alertCounts(alerts)).toEqual({ all: 4, met: 1, failed: 1, paused: 1 });
  expect(filterAlerts(alerts, 'met').map((item) => item.id)).toEqual([1]);
  expect(filterAlerts(alerts, 'failed').map((item) => item.id)).toEqual([2]);
  expect(filterAlerts(alerts, 'paused').map((item) => item.id)).toEqual([3]);
  expect(filterAlerts(alerts, 'all')).toHaveLength(4);
});

test('the distance from the limit is a plain number without a sign, and exact to the decimals the numbers have', () => {
  expect(distance('57', '50')).toBe('7');
  expect(distance('48', '50')).toBe('2');
  expect(distance('50.5', '50')).toBe('0.5');
  expect(distance('0.1', '0.3')).toBe('0.2');
  expect(distance('abc', '50')).toBeNull();
});
