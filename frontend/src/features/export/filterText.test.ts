import { expect, test } from 'vitest';

import type { DashboardFilter } from '../../api/types';
import { t } from '../../i18n';
import { appliedFilterPairs } from './filterText';

function filter(name: string, label: string): DashboardFilter {
  return { name, label, kind: 'text', multiple: true, allowed_values: [] };
}

test('only filters with a value are listed, by their label', () => {
  const pairs = appliedFilterPairs([filter('city', 'المدينة'), filter('channel', 'القناة')], { city: ['الرياض', 'جدة'], channel: [] }, (values) => values.join('، '));
  expect(pairs).toEqual([{ label: 'المدينة', value: 'الرياض، جدة' }]);
});

test('a filter with no label is named by its field name', () => {
  expect(appliedFilterPairs([filter('city', '')], { city: ['x'] }, (values) => values.join(', '))).toEqual([{ label: 'city', value: 'x' }]);
});

test('no applied value means no pairs', () => {
  expect(appliedFilterPairs([filter('city', 'المدينة')], {}, (values) => values.join(', '))).toEqual([]);
});

const TODAY = new Date(2026, 11, 9, 12);
const joined = (values: readonly string[]) => values.join('، ');

function date(name: string, extra: Partial<DashboardFilter> = {}): DashboardFilter {
  return { name, label: name, kind: 'date', multiple: false, allowed_values: [], ...extra };
}

test('two date filters holding a ready-made period are one pair, named with its dates', () => {
  const filters = [date('from', { label: 'من', range_to: 'to' }), date('to', { label: 'إلى' }), filter('city', 'المدينة')];
  const pairs = appliedFilterPairs(filters, { from: ['@day:29'], to: ['@day:0'], city: ['جدة'] }, joined, TODAY);
  expect(pairs).toEqual([
    { label: t('period.label'), value: 'آخر 30 يوماً (10 نوفمبر – 9 ديسمبر)' },
    { label: 'المدينة', value: 'جدة' },
  ]);
});

test('a relative date outside a ready-made period is written as the day it means, never as @day', () => {
  const filters = [date('from', { label: 'من', range_to: 'to' }), date('to', { label: 'إلى' })];
  const pairs = appliedFilterPairs(filters, { from: ['@day:12'], to: ['@day:0'] }, joined, TODAY);
  expect(pairs).toEqual([
    { label: 'من', value: '2026-11-27' },
    { label: 'إلى', value: '2026-12-09' },
  ]);
  expect(JSON.stringify(pairs)).not.toContain('@');
});

test('a period with only one end applied, or typed dates, still reads as dates', () => {
  const filters = [date('from', { label: 'من', range_to: 'to' }), date('to', { label: 'إلى' })];
  expect(appliedFilterPairs(filters, { from: ['@month:1'] }, joined, TODAY)).toEqual([{ label: 'من', value: '2026-11-01' }]);
  expect(appliedFilterPairs(filters, { from: ['2026-10-01'], to: ['2026-10-31'] }, joined, TODAY)).toEqual([
    { label: 'من', value: '2026-10-01' },
    { label: 'إلى', value: '2026-10-31' },
  ]);
});
