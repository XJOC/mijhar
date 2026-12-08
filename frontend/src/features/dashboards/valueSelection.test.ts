import { describe, expect, it } from 'vitest';

import type { DashboardFilter } from '../../api/types';
import { readFilterValues, writeFilterValues } from './filters';
import {
  changeCount,
  chipSummary,
  goneValues,
  pickOne,
  sameSelection,
  toggleValue,
} from './valueSelection';

const CITIES = [
  { value: '1', label: 'الرياض' },
  { value: '2', label: 'جدة' },
  { value: '6', label: 'الخبر' },
];

function listFilter(multiple: boolean): DashboardFilter {
  return {
    name: 'city',
    label: 'المدينة',
    kind: 'text',
    multiple,
    allowed_values: [],
    values_query: { project_id: 1, sql: 'SELECT id, name FROM cities' },
  };
}

describe('toggleValue', () => {
  it('adds a value in the list order, not the click order', () => {
    const first = toggleValue(CITIES, [], '6');
    expect(toggleValue(CITIES, first, '1')).toEqual(['1', '6']);
  });

  it('removes a value that is chosen', () => {
    expect(toggleValue(CITIES, ['1', '2'], '1')).toEqual(['2']);
  });

  it('keeps a value the list does not have, ahead of the list ones', () => {
    expect(toggleValue(CITIES, ['99'], '2')).toEqual(['99', '2']);
  });
});

describe('what the link gets', () => {
  it('a single pick writes one param, and "all" writes none', () => {
    const filters = [listFilter(false)];
    const picked = writeFilterValues(filters, { city: pickOne('6') }, new URLSearchParams('city=1&x=y'));
    expect(picked.getAll('city')).toEqual(['6']);
    expect(picked.get('x')).toBe('y');
    const cleared = writeFilterValues(filters, { city: pickOne('') }, picked);
    expect(cleared.has('city')).toBe(false);
  });

  it('a multiple choice writes each value once, in the list order', () => {
    const filters = [listFilter(true)];
    let draft: string[] = [];
    for (const value of ['6', '1', '2', '2']) {
      draft = toggleValue(CITIES, draft, value);
    }
    const params = writeFilterValues(filters, { city: draft }, new URLSearchParams());
    expect(params.getAll('city')).toEqual(['1', '6']);
    expect(readFilterValues(filters, new URLSearchParams(params.toString()))).toEqual({ city: ['1', '6'] });
  });

  it('reads back a value the list does not have, so an old link still runs', () => {
    const values = readFilterValues([listFilter(true)], new URLSearchParams('city=99'));
    expect(values).toEqual({ city: ['99'] });
  });
});

describe('sameSelection and changeCount', () => {
  it('compares as sets, ignoring order', () => {
    expect(sameSelection(['1', '2'], ['2', '1'])).toBe(true);
    expect(sameSelection(['1'], ['1', '2'])).toBe(false);
  });

  it('counts what was added plus what was removed', () => {
    expect(changeCount(['1', '2'], ['2', '3'])).toBe(2);
    expect(changeCount(['1'], ['1'])).toBe(0);
  });
});

describe('goneValues', () => {
  it('lists the values the list no longer has', () => {
    expect(goneValues(['1', '99'], CITIES, false)).toEqual(['99']);
  });

  it('names none when the list was cut, because the value may sit past the cut', () => {
    expect(goneValues(['99'], CITIES, true)).toEqual([]);
  });
});

describe('chipSummary', () => {
  const label = (value: string) => CITIES.find((option) => option.value === value)?.label;

  it('says "all" with no value', () => {
    expect(chipSummary([], label)).toEqual({ kind: 'all' });
  });

  it('shows the label of one value, or the value itself when the list does not know it', () => {
    expect(chipSummary(['6'], label)).toEqual({ kind: 'one', text: 'الخبر', mono: false });
    expect(chipSummary(['99'], label)).toEqual({ kind: 'one', text: '99', mono: true });
    expect(chipSummary(['Abha'], label)).toEqual({ kind: 'one', text: 'Abha', mono: false });
  });

  it('joins two labels, and counts three or more', () => {
    expect(chipSummary(['1', '6'], label)).toEqual({ kind: 'two', first: 'الرياض', second: 'الخبر' });
    expect(chipSummary(['1', '2', '6'], label)).toEqual({ kind: 'count', count: 3 });
  });
});
