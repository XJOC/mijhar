import { expect, test } from 'vitest';

import { bellState, newAlertParams, newAlertPath, newReportPath } from './alertLinks';

test('a new alert on a card opens the editor with the card, its dashboard and the filters in view', () => {
  const path = newAlertPath({ id: 41, dashboard_id: 11 }, { city: ['الرياض'], day: [] });
  const url = new URL(path, 'http://x.test');
  expect(url.pathname).toBe('/settings/alerts/new');
  expect(url.searchParams.get('card')).toBe('41');
  expect(url.searchParams.get('dashboard')).toBe('11');
  expect(JSON.parse(url.searchParams.get('filters') ?? '')).toEqual({ city: ['الرياض'] });
});

test('filters with no value are left out of the link altogether', () => {
  const url = new URL(newAlertPath({ id: 41, dashboard_id: 11 }, { city: [], day: [] }), 'http://x.test');
  expect(url.searchParams.has('filters')).toBe(false);
});

test('the editor reads the link back, and a hand-edited one gives nothing rather than a crash', () => {
  const link = new URL(newAlertPath({ id: 41, dashboard_id: 11 }, { city: ['الرياض'] }), 'http://x.test');
  expect(newAlertParams(link.searchParams)).toEqual({ card: 41, dashboard: 11, filters: { city: ['الرياض'] } });
  expect(newAlertParams(new URLSearchParams('card=abc&filters=%7Bnot json'))).toEqual({ card: null, dashboard: null, filters: {} });
  expect(newAlertParams(new URLSearchParams('card=5&filters=%7B%22a%22%3A%5B1%5D%7D'))).toEqual({ card: 5, dashboard: null, filters: {} });
});

test('the bell shows the loudest state among the card\'s alerts, and nothing when it has none', () => {
  expect(bellState({ count: 0, met: 0, failed: 0 })).toBeNull();
  expect(bellState({ count: 2, met: 0, failed: 0 })).toBe('ok');
  expect(bellState({ count: 2, met: 1, failed: 0 })).toBe('met');
  expect(bellState({ count: 2, met: 1, failed: 1 })).toBe('failed');
});

test('a new report of a dashboard carries the dashboard and the filters in view', () => {
  const url = new URL(newReportPath(11, { city: ['الرياض'], day: [] }), 'http://x.test');
  expect(url.pathname).toBe('/settings/reports/new');
  expect(newAlertParams(url.searchParams)).toEqual({ card: null, dashboard: 11, filters: { city: ['الرياض'] } });
});
