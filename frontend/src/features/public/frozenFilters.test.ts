import { expect, test } from 'vitest';

import { t } from '../../i18n';
import { frozenFilters, publicFrozenFilters } from './frozenFilters';

test('a link names its filters by the dashboard titles and drops empty ones', () => {
  const labels: Record<string, string> = { city: 'المدينة' };
  expect(frozenFilters({ city: ['الرياض', 'جدة'], status: [] }, (name) => labels[name] ?? name)).toEqual([{ label: 'المدينة', value: 'الرياض وجدة' }]);
});

test('a filter with no title shows the word "فلتر" and never its variable name', () => {
  const pairs = publicFrozenFilters([
    { label: '', values: ['2024-01-01'] },
    { label: '  ', values: ['x'] },
    { label: 'المدينة', values: ['الرياض'] },
  ]);
  expect(pairs).toEqual([
    { label: 'فلتر', value: '2024-01-01' },
    { label: 'فلتر', value: 'x' },
    { label: 'المدينة', value: 'الرياض' },
  ]);
});

test('a public filter with no value is not shown', () => {
  expect(publicFrozenFilters([{ label: 'المدينة', values: [] }])).toEqual([]);
});

const TODAY = new Date(2026, 11, 9, 12);

test('a link holding a ready-made period shows its name and dates once, in the place of the start', () => {
  const labels: Record<string, string> = { city: 'المدينة', from: 'من', to: 'إلى' };
  const pairs = frozenFilters({ city: ['جدة'], from: ['@day:29'], to: ['@day:0'] }, (name) => labels[name] ?? name, TODAY);
  expect(pairs).toEqual([
    { label: 'المدينة', value: 'جدة' },
    { label: t('period.label'), value: 'آخر 30 يوماً (10 نوفمبر – 9 ديسمبر)' },
  ]);
});

test('any other relative date shows as the day it means', () => {
  expect(frozenFilters({ day: ['@day:12'] }, (name) => name, TODAY)).toEqual([{ label: 'day', value: '2026-11-27' }]);
});

test('the public page does the same for its titled filters', () => {
  const pairs = publicFrozenFilters(
    [
      { label: 'من', values: ['@month:1'] },
      { label: 'إلى', values: ['@month_end:1'] },
      { label: 'المدينة', values: ['الرياض', 'جدة'] },
    ],
    TODAY,
  );
  expect(pairs).toEqual([
    { label: t('period.label'), value: 'الشهر الماضي (1 – 30 نوفمبر)' },
    { label: 'المدينة', value: 'الرياض وجدة' },
  ]);
  expect(publicFrozenFilters([{ label: 'يوم', values: ['@day:3'] }], TODAY)).toEqual([{ label: 'يوم', value: '2026-12-06' }]);
});
