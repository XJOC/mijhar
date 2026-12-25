import { describe, expect, it } from 'vitest';

import type { DashboardFilter } from '../../api/types';
import { clickedLabel, filtersInForce, markText, rowsFooter } from './rowsText';
import { boardPath, readRowsClick, readRowsState, rowsPath } from './rowsLink';

function filter(name: string, extra: Partial<DashboardFilter> = {}): DashboardFilter {
  return { name, label: name, kind: 'text', multiple: false, allowed_values: [], ...extra };
}

const filters = [filter('city', { label: 'المدينة', multiple: true }), filter('from', { kind: 'date' })];

describe('rows history', () => {
  it('distinguishes a direct link from an expired or malformed jump', () => {
    expect(readRowsState(null, 'current')).toBeNull();
    expect(readRowsState({ figure: 'old' }, 'current')).toBeUndefined();
    expect(readRowsState({ access: 'old', figure: 'old' }, 'current')).toBeUndefined();
    expect(readRowsState({ access: 'current', figure: 42 }, 'current')).toBeUndefined();
    expect(readRowsState({ access: 'current', figure: null }, 'current')).toEqual({ access: 'current', figure: null });
  });
});

describe('the rows page address', () => {
  it('writes the click and the dashboard filters, and reads the click back with an Arabic value', () => {
    const path = rowsPath(7, { card: 3, column: 'city', value: 'الرياض' }, filters, { city: ['جدة', 'مكة'], from: ['2024-01-01'] });
    expect(path.startsWith('/dashboards/7/rows?')).toBe(true);
    const params = new URL(path, 'http://x').searchParams;
    expect(readRowsClick(params)).toEqual({ card: 3, column: 'city', value: 'الرياض' });
    expect(params.getAll('city')).toEqual(['جدة', 'مكة']);
    expect(params.get('from')).toBe('2024-01-01');
  });

  it('keeps a value with characters that need escaping whole', () => {
    const click = { card: 1, column: 'a b', value: 'x&y=z #1 ٣' };
    const params = new URL(rowsPath(1, click, [], {}), 'http://x').searchParams;
    expect(readRowsClick(params)).toEqual(click);
  });

  it('reads no click from an address without the card, the column or the value', () => {
    expect(readRowsClick(new URLSearchParams('col=c&value=v'))).toBeNull();
    expect(readRowsClick(new URLSearchParams('card=0&col=c&value=v'))).toBeNull();
    expect(readRowsClick(new URLSearchParams('card=x&col=c&value=v'))).toBeNull();
    expect(readRowsClick(new URLSearchParams('card=1&value=v'))).toBeNull();
    expect(readRowsClick(new URLSearchParams('card=1&col=c'))).toBeNull();
    expect(readRowsClick(new URLSearchParams('card=1&col=c&value='))).toEqual({ card: 1, column: 'c', value: '' });
  });

  it('carries both values of a split mark, and opens nothing with half of the second', () => {
    const click = { card: 3, column: 'city', value: 'جدة', split: { column: 'pay', value: 'نقدي' } };
    const params = new URL(rowsPath(7, click, [filter('split_col')], { split_col: ['x'] }), 'http://x').searchParams;
    expect(params.getAll('split_col')).toEqual(['pay']);
    expect(readRowsClick(params)).toEqual(click);
    params.delete('split_value');
    expect(readRowsClick(params)).toBeNull();
  });

  it('leaves no second condition in the address of a mark that has one value', () => {
    const params = new URL(rowsPath(7, { card: 3, column: 'city', value: 'جدة' }, [filter('split_col')], { split_col: ['x'] }), 'http://x').searchParams;
    expect(readRowsClick(params)).toEqual({ card: 3, column: 'city', value: 'جدة' });
  });

  it('goes back to the dashboard with the same filters and none of the click', () => {
    expect(boardPath(7, filters, { city: ['جدة'] })).toBe(`/dashboards/7?city=${encodeURIComponent('جدة')}`);
    expect(boardPath(7, filters, {})).toBe('/dashboards/7');
  });
});

describe('the rows page text', () => {
  it('says the count under the limit, and the first rows at it', () => {
    expect(rowsFooter(284, false)).toBe('284 صفاً');
    expect(rowsFooter(1, false)).toBe('صف واحد');
    expect(rowsFooter(1000, true)).toContain('1,000');
    expect(rowsFooter(1000, true)).toContain('CSV');
    expect(rowsFooter(812, true)).toContain('812');
  });

  it('writes a date a mark stands for as the table under it does', () => {
    expect(markText({ value: '2026-09', split: { value: 'نقدي' } })).toBe('سبتمبر 2026، نقدي');
    expect(markText({ value: '1234' })).toBe('1234');
  });

  it('lists only the filters that hold a value, and names the clicked field by its filter', () => {
    expect(filtersInForce(filters, { city: ['جدة', 'مكة'], from: [] })).toEqual([{ label: 'المدينة', text: 'جدة، مكة' }]);
    expect(filtersInForce(filters, {})).toEqual([]);
    expect(clickedLabel('city', filters)).toBe('المدينة');
    expect(clickedLabel('region', filters)).toBe('region');
  });
});
