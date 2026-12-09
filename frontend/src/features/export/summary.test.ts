import { expect, test } from 'vitest';

import { cardsSummary, filtersSummary } from './summary';

test('cards in all tabs are counted with the tabs', () => {
  expect(cardsSummary({ queries: 12, tabs: 3 }, null, true)).toBe('12 بطاقة استعلام في 3 تبويبات');
});

test('cards of one tab are named with the tab', () => {
  expect(cardsSummary({ queries: 7, tabs: 1 }, { name: 'نظرة عامة' }, true)).toBe('7 بطاقات استعلام في «نظرة عامة»');
});

test('a dashboard without tabs names no tab', () => {
  expect(cardsSummary({ queries: 1, tabs: 1 }, null, false)).toBe('بطاقة استعلام واحدة');
});

test('the filters line pairs each name with its values, and says so when none is applied', () => {
  const filters = [{ name: 'city', label: 'المدينة', kind: 'text' as const, multiple: true, allowed_values: [] }];
  expect(filtersSummary(filters, { city: ['الرياض'] })).toBe('المدينة الرياض');
  expect(filtersSummary(filters, { city: [] })).toBe('بلا فلاتر مطبّقة');
});
