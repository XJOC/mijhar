import { describe, expect, it } from 'vitest';

import type { Cell, DashboardFilter, QueryResult, VisualConfig } from '../../api/types';
import { CHART_TYPES } from './chartTypes';
import { clearAxes, keepSaved, needsAxes, shownAxes, toggleMoney, toggleY, toPreviewBody, valueColumns, xColumns } from './previewInput';

function filter(name: string, multiple: boolean): DashboardFilter {
  return { name, label: name, kind: 'text', multiple, allowed_values: [] };
}

describe('toPreviewBody', () => {
  it('sends every filter definition and only the values that were given, trimmed', () => {
    const filters = [filter('city', true), filter('from', false), filter('to', false)];
    expect(toPreviewBody('SELECT 1', filters, { city: [' Riyadh ', '', 'Jeddah'], from: [' '], to: [] })).toEqual({
      sql: 'SELECT 1',
      filters,
      values: { city: ['Riyadh', 'Jeddah'] },
    });
  });

  it('leaves out values of a filter the dashboard no longer has', () => {
    expect(toPreviewBody('SELECT 1', [], { gone: ['x'] }).values).toEqual({});
  });

  it('sends an empty object when nothing was typed', () => {
    expect(toPreviewBody('SELECT 1', [], {}).values).toEqual({});
  });
});

describe('needsAxes', () => {
  it('is false for kpi and table only', () => {
    expect(CHART_TYPES.filter((type) => !needsAxes(type))).toEqual(['kpi', 'table']);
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

describe('automatic axes in the editor', () => {
  const sales: QueryResult = { columns: ['city', 'orders', 'revenue'], rows: [['الرياض', 10, '1500.50']], truncated: false };
  const blank: VisualConfig = { x: null, y: [], money: [] };

  it('shows the picked axes as automatic, and the saved settings stay empty', () => {
    expect(shownAxes(sales, 'bar', blank)).toEqual({ visual: { x: 'city', y: ['orders', 'revenue'], money: [] }, autoX: true, autoY: true });
  });

  it('shows nothing automatic before a result arrives', () => {
    expect(shownAxes(null, 'bar', blank)).toEqual({ visual: blank, autoX: false, autoY: false });
  });

  it('an untouched picker saves the empty axes again', () => {
    const shown = shownAxes(sales, 'bar', blank);
    expect(keepSaved(blank, shown.visual, shown.visual)).toEqual(blank);
  });

  it('a changed x is saved alone, and the value columns stay automatic', () => {
    const shown = shownAxes(sales, 'bar', blank);
    expect(keepSaved(blank, shown.visual, { ...shown.visual, x: 'orders' })).toEqual({ x: 'orders', y: [], money: [] });
  });

  it('a changed value list is saved in full, and x stays automatic', () => {
    const shown = shownAxes(sales, 'bar', blank);
    expect(keepSaved(blank, shown.visual, { ...shown.visual, y: ['revenue'] })).toEqual({ x: null, y: ['revenue'], money: [] });
  });

  it('a saved axis is kept when another control changes', () => {
    const saved: VisualConfig = { x: 'city', y: ['orders'], money: [] };
    const shown = shownAxes(sales, 'bar', saved);
    expect(shown).toEqual({ visual: saved, autoX: false, autoY: false });
    expect(keepSaved(saved, shown.visual, { ...shown.visual, money: ['revenue'] })).toEqual({ ...saved, money: ['revenue'] });
  });

  it('clearing the axes returns them to automatic and keeps the other settings', () => {
    expect(clearAxes({ x: 'city', y: ['orders'], money: ['orders'] })).toEqual({ x: null, y: [], money: ['orders'] });
  });
});
