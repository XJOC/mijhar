import { describe, expect, it } from 'vitest';

import type { DashboardFilter } from '../../api/types';
import { isListFilter, readFilterValues, splitValues, writeFilterValues } from './filters';

function filter(name: string, extra: Partial<DashboardFilter> = {}): DashboardFilter {
  return { name, label: name, kind: 'text', multiple: false, allowed_values: [], ...extra };
}

const CITY = filter('city', { multiple: true, allowed_values: ['الرياض', 'جدة'] });
const FROM = filter('from', { kind: 'date' });
const TAGS = filter('tags', { multiple: true });

describe('readFilterValues', () => {
  it('sends every filter, an absent one as an empty list', () => {
    const values = readFilterValues([CITY, FROM], new URLSearchParams('from=2024-01-01'));
    expect(values).toEqual({ city: [], from: ['2024-01-01'] });
  });

  it('keeps every value of a multiple filter, once each', () => {
    const params = new URLSearchParams([['city', 'جدة'], ['city', 'الرياض'], ['city', 'جدة']]);
    expect(readFilterValues([CITY], params)).toEqual({ city: ['جدة', 'الرياض'] });
  });

  it('keeps only the first value of a single filter', () => {
    const params = new URLSearchParams([['from', '2024-01-01'], ['from', '2024-02-01']]);
    expect(readFilterValues([FROM], params)).toEqual({ from: ['2024-01-01'] });
  });

  it('drops blank values, values outside the list and names the dashboard does not define', () => {
    const params = new URLSearchParams([['city', 'مكة'], ['city', ' '], ['other', 'x'], ['tags', '']]);
    expect(readFilterValues([CITY, TAGS], params)).toEqual({ city: [], tags: [] });
  });

  it('accepts any value when the filter has no list', () => {
    const params = new URLSearchParams([['tags', 'a'], ['tags', 'ب']]);
    expect(readFilterValues([TAGS], params)).toEqual({ tags: ['a', 'ب'] });
  });
});

describe('writeFilterValues', () => {
  it('writes each value as its own param and keeps params that are not filters', () => {
    const next = writeFilterValues(
      [CITY, FROM],
      { city: ['الرياض', 'جدة'], from: [] },
      new URLSearchParams('from=2024-01-01&tab=x'),
    );
    expect(next.getAll('city')).toEqual(['الرياض', 'جدة']);
    expect(next.has('from')).toBe(false);
    expect(next.get('tab')).toBe('x');
  });

  it('reads back what it wrote', () => {
    const values = { city: ['جدة'], from: ['2024-03-01'], tags: ['a', 'b'] };
    const params = writeFilterValues([CITY, FROM, TAGS], values, new URLSearchParams());
    expect(readFilterValues([CITY, FROM, TAGS], new URLSearchParams(params.toString()))).toEqual(values);
  });

  it('leaves out blank values', () => {
    const next = writeFilterValues([TAGS], { tags: ['', '  ', 'a'] }, new URLSearchParams());
    expect(next.getAll('tags')).toEqual(['a']);
  });
});

describe('splitValues', () => {
  it('splits on Latin and Arabic commas and trims', () => {
    expect(splitValues(' a, ب ،ج ,, ')).toEqual(['a', 'ب', 'ج']);
  });

  it('reads an empty box as no value', () => {
    expect(splitValues('')).toEqual([]);
  });
});

describe('isListFilter', () => {
  it('is true only for a filter with a values query', () => {
    expect(isListFilter(filter('city', { values_query: { project_id: 1, sql: 'SELECT 1' } }))).toBe(true);
    expect(isListFilter(filter('city', { values_query: null }))).toBe(false);
    expect(isListFilter(filter('city'))).toBe(false);
  });
});

describe('imported dashboard defaults', () => {
  const city = { ...CITY, default_values: ['جدة'] };
  const period = { ...FROM, default_values: ['2025-05-22'] };
  const filters = [city, period];

  it('starts with each missing filter and respects an explicit URL value, even an empty one', () => {
    const link = new URLSearchParams('tab=2&card=4');
    expect(readFilterValues(filters, link)).toEqual({ city: ['جدة'], from: ['2025-05-22'] });
    link.set('city', 'الرياض');
    expect(readFilterValues(filters, link)).toEqual({ city: ['الرياض'], from: ['2025-05-22'] });
    link.set('city', '');
    expect(readFilterValues(filters, link)).toEqual({ city: [], from: ['2025-05-22'] });
  });

  it('preserves clearing through switching tabs and reloading without changing old links', () => {
    const start = new URLSearchParams('city=جدة&tab=2&card=4&tags=old');
    const next = writeFilterValues([...filters, TAGS], {}, start);
    next.set('tab', '3');
    expect(next.toString()).toBe('tab=3&card=4&city=&from=');
    expect(readFilterValues(filters, new URLSearchParams(next.toString()))).toEqual({ city: [], from: [] });
  });
});
