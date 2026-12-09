import { expect, test } from 'vitest';

import type { DashboardFilter } from '../../api/types';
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
