import { describe, expect, it } from 'vitest';

import type { DashboardFilter } from '../../api/types';
import { CHART_TYPES } from './chartTypes';
import { axisColumns, moneyColumns, needsAxes, textToValues, toggleMoney, toggleY, toPreviewBody } from './previewInput';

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

describe('axisColumns', () => {
  it('lists the result columns, then saved ones the result lacks, once each', () => {
    expect(axisColumns(['day', 'total'], { x: 'month', y: ['total', 'count', 'month'], money: [] })).toEqual([
      'day',
      'total',
      'month',
      'count',
    ]);
  });

  it('is the result columns when nothing is saved', () => {
    expect(axisColumns(['a'], { x: null, y: [], money: [] })).toEqual(['a']);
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

  it('start empty and list every result column, then saved ones the result lost', () => {
    expect(moneyColumns(['day', 'total', 'fee'], visual)).toEqual(['day', 'total', 'fee']);
    expect(moneyColumns(['day', 'total'], { ...visual, money: ['fee', 'total'] })).toEqual(['day', 'total', 'fee']);
  });

  it('keep the order of the list whatever order they were ticked in', () => {
    const options = ['day', 'total', 'fee'];
    const picked = toggleMoney(options, toggleMoney(options, visual, 'fee', true), 'total', true);
    expect(picked.money).toEqual(['total', 'fee']);
    expect(picked.y).toEqual(['total']);
    expect(toggleMoney(options, picked, 'fee', false).money).toEqual(['total']);
  });
});
