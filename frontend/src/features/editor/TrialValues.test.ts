import { expect, test } from 'vitest';

import type { DashboardFilter } from '../../api/types';
import { trialFilters } from './TrialValues';
import { emptyWidget } from './widgetInput';

const filter = (name: string): DashboardFilter => ({ name, label: name, kind: 'text', multiple: false, allowed_values: [] });
const filters = ['city', 'channel', 'from', 'to'].map(filter);

const names = (sql_query: string, more: Partial<ReturnType<typeof emptyWidget>> = {}, access: 'admin' | 'looks' = 'admin') =>
  trialFilters({ form: { ...emptyWidget(1), sql_query, ...more }, filters, access }).map(({ name }) => name);

test('a value is tried for the filters the question names, in the order of the page that has them', () => {
  expect(names('SELECT 1')).toEqual([]);
  expect(names('SELECT 1 WHERE channel = {{ channel }} [[AND city IN ({{city}})]]')).toEqual(['city', 'channel']);
  expect(names('SELECT 1 WHERE x = {{gone}}')).toEqual([]);
});

test('the rows behind a mark and a comparison of periods name filters of their own', () => {
  expect(names('SELECT 1', { rows_sql: 'SELECT 1 WHERE city = {{city}}' })).toEqual(['city']);
  const period = { from: 'from', to: 'to', time_zone: 'UTC', comparison: 'previous' as const, coverage_start: '2024-01-01', coverage_end: '2024-02-29' };
  expect(names('SELECT 1', { visual_config: { x: null, y: [], money: [], period } })).toEqual(['from', 'to']);
});

test('whoever is not sent the query is offered every filter', () => {
  expect(names('', {}, 'looks')).toEqual(['city', 'channel', 'from', 'to']);
});
