import { expect, test } from 'vitest';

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
