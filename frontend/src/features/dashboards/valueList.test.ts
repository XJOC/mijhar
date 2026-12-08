import { describe, expect, it } from 'vitest';

import type { QueryResult } from '../../api/types';
import { readValueList, VALUE_LIST_LIMIT } from './valueList';

function result(columns: string[], rows: QueryResult['rows'], truncated = false): QueryResult {
  return { columns, rows, truncated };
}

function listOf(read: ReturnType<typeof readValueList>) {
  if (!read.ok) {
    throw new Error('expected a list');
  }
  return read.list;
}

describe('readValueList', () => {
  it('reads one column as value and label together', () => {
    const list = listOf(readValueList(result(['city'], [['Riyadh'], ['Jeddah']])));
    expect(list.options).toEqual([
      { value: 'Riyadh', label: 'Riyadh' },
      { value: 'Jeddah', label: 'Jeddah' },
    ]);
    expect(list.labelled).toBe(false);
  });

  it('reads the second column as the label of the first', () => {
    const list = listOf(readValueList(result(['id', 'name'], [[6, 'Khobar'], [1, 'Riyadh']])));
    expect(list.options).toEqual([
      { value: '6', label: 'Khobar' },
      { value: '1', label: 'Riyadh' },
    ]);
    expect(list.labelled).toBe(true);
  });

  it('drops NULL values and keeps the first row of a repeated value', () => {
    const list = listOf(readValueList(result(['id', 'name'], [[null, 'x'], [2, 'First'], [2, 'Second'], [3, 'Third']])));
    expect(list.options.map((option) => option.value)).toEqual(['2', '3']);
    expect(list.options[0]?.label).toBe('First');
  });

  it('shows the value when a row has no label', () => {
    const list = listOf(readValueList(result(['id', 'name'], [[4, null]])));
    expect(list.options).toEqual([{ value: '4', label: '4' }]);
  });

  it('sends every value as text: DECIMAL keeps its digits and a boolean is 1 or 0', () => {
    const list = listOf(readValueList(result(['v'], [['47.10'], [2.5], [true], [false]])));
    expect(list.options.map((option) => option.value)).toEqual(['47.10', '2.5', '1', '0']);
  });

  it('drops a blank value, which the link cannot carry', () => {
    const list = listOf(readValueList(result(['v'], [[''], ['  '], ['a']])));
    expect(list.options.map((option) => option.value)).toEqual(['a']);
  });

  it('gives a sentence for a result that is not one or two columns', () => {
    for (const columns of [[], ['a', 'b', 'c']]) {
      const read = readValueList(result(columns, []));
      expect(read).toEqual({ ok: false, problem: 'valuelist.columns' });
    }
  });

  it('is an empty list, not a problem, when the query returned no rows', () => {
    const list = listOf(readValueList(result(['v'], [])));
    expect(list.options).toEqual([]);
    expect(list.truncated).toBe(false);
  });

  it('carries the server cut, and cuts a longer list itself', () => {
    expect(listOf(readValueList(result(['v'], [['a']], true))).truncated).toBe(true);
    const rows = Array.from({ length: VALUE_LIST_LIMIT + 5 }, (_, index) => [String(index)]);
    const list = listOf(readValueList(result(['v'], rows)));
    expect(list.options).toHaveLength(VALUE_LIST_LIMIT);
    expect(list.truncated).toBe(true);
  });
});
