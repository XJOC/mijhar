import { describe, expect, it } from 'vitest';

import type { Cell, DashboardFilter, QueryResult } from '../../api/types';
import { CHART_TYPES } from './chartTypes';
import { needsAxes, textToValues, toggleMoney, toggleY, toPreviewBody, valueColumns, xColumns } from './previewInput';

function filter(name: string, multiple: boolean): DashboardFilter {
  return { name, label: name, kind: 'text', multiple, allowed_values: [] };
}

describe('textToValues', () => {
  it('reads one value per line for a multiple filter, without blanks', () => {
    expect(textToValues(' Riyadh \n\nJeddah\n', true)).toEqual(['Riyadh', 'Jeddah']);
  });

  it('keeps a single filter whole, commas and all', () => {
    expect(textToValues(' a, b ', false)).toEqual(['a, b']);
    expect(textToValues('  ', false)).toEqual([]);
  });
});

describe('toPreviewBody', () => {
  it('sends every filter definition and only the values that were typed', () => {
    const filters = [filter('city', true), filter('from', false)];
    expect(toPreviewBody('SELECT 1', filters, { city: 'Riyadh\nJeddah', from: ' ' })).toEqual({
      sql: 'SELECT 1',
      filters,
      values: { city: ['Riyadh', 'Jeddah'] },
    });
  });

  it('sends an empty object when nothing was typed', () => {
    expect(toPreviewBody('SELECT 1', [], {}).values).toEqual({});
  });
});

describe('needsAxes', () => {
  it('is false for kpi and table only', () => {
    expect(CHART_TYPES.map(needsAxes)).toEqual([
      false,
      true,
      true,
      true,
      true,
      false,
    ]);
  });
});

function result(columns: string[], rows: Cell[][]): QueryResult {
  return { columns, rows, truncated: false };
}

describe('xColumns', () => {
  it('lists every result column, then a saved x the result lacks', () => {
    expect(xColumns(['day', 'total'], { x: 'month', y: ['total'], money: [] })).toEqual(['day', 'total', 'month']);
    expect(xColumns(['day', 'total'], { x: 'day', y: [], money: [] })).toEqual(['day', 'total']);
    expect(xColumns(['a'], { x: null, y: [], money: [] })).toEqual(['a']);
  });
});

describe('valueColumns', () => {
  const rows: Cell[][] = [
    ['2026-11-06', 'Riyadh', 120, '47.10', null],
    ['2026-11-07', 'Jeddah', null, '-3.50', null],
  ];
  const preview = result(['day', 'city', 'total', 'fees', 'unknown'], rows);

  it('lists numbers, DECIMAL text and all-NULL columns, not dates or text', () => {
    expect(valueColumns(preview, [])).toEqual(['total', 'fees', 'unknown']);
  });

  it('keeps a saved column in place though it is no longer numeric', () => {
    expect(valueColumns(preview, ['city'])).toEqual(['city', 'total', 'fees', 'unknown']);
  });

  it('keeps saved columns the result lost after the result columns, once each', () => {
    expect(valueColumns(preview, ['refunds', 'total', 'refunds'])).toEqual(['total', 'fees', 'unknown', 'refunds']);
  });

  it('lists every column of an empty result, whose types are unknown', () => {
    expect(valueColumns(result(['day', 'total'], []), [])).toEqual(['day', 'total']);
  });
});

describe('toggleY', () => {
  const options = ['day', 'total', 'count'];

  it('keeps the column order of the options', () => {
    const visual = toggleY(options, { x: 'day', y: ['count'], money: [] }, 'total', true);
    expect(visual).toEqual({ x: 'day', y: ['total', 'count'], money: [] });
  });

  it('removes a column', () => {
    expect(toggleY(options, { x: 'day', y: ['total', 'count'], money: [] }, 'total', false).y).toEqual(['count']);
  });
});

describe('amount columns', () => {
  const visual = { x: 'day', y: ['total'], money: [] };

  it('keep the order of the list whatever order they were ticked in', () => {
    const options = ['day', 'total', 'fee'];
    const picked = toggleMoney(options, toggleMoney(options, visual, 'fee', true), 'total', true);
    expect(picked.money).toEqual(['total', 'fee']);
    expect(picked.y).toEqual(['total']);
    expect(toggleMoney(options, picked, 'fee', false).money).toEqual(['total']);
  });
});
