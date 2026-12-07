import { describe, expect, it } from 'vitest';

import type { Widget } from '../../api/types';
import { defaultHeight, EMPTY_WIDGET, toNewWidget, toWidgetBody, validateWidget, widgetToForm } from './widgetInput';

const saved: Widget = {
  id: 7,
  dashboard_id: 3,
  title: 'Sales',
  chart_type: 'bar',
  sql_query: 'SELECT day, total FROM t',
  visual_config: { x: 'day', y: ['total'], money: [] },
  position: 4,
  width: 3,
  height: 3,
};

describe('validateWidget', () => {
  it('requires a title and SQL', () => {
    expect(validateWidget(EMPTY_WIDGET)).toEqual({ title: 'form.required', sql_query: 'form.required' });
    expect(validateWidget({ ...EMPTY_WIDGET, title: ' ', sql_query: '\n ' })).toEqual({
      title: 'form.required',
      sql_query: 'form.required',
    });
  });

  it('passes a filled form', () => {
    expect(validateWidget(widgetToForm(saved))).toEqual({});
  });
});

describe('toNewWidget', () => {
  it('goes after the last widget with the default width and height, SQL as written', () => {
    const form = { ...EMPTY_WIDGET, title: ' Count ', sql_query: '  SELECT 1\n' };
    expect(toNewWidget(3, form, [saved])).toEqual({
      dashboard_id: 3,
      title: 'Count',
      chart_type: 'table',
      sql_query: '  SELECT 1\n',
      visual_config: { x: null, y: [], money: [] },
      position: 5,
      width: 2,
      height: 2,
    });
  });
});

describe('toWidgetBody', () => {
  it('keeps the saved position, width and height', () => {
    const form = { ...widgetToForm(saved), chart_type: 'line' as const };
    expect(toWidgetBody(saved, form)).toEqual({
      title: 'Sales',
      chart_type: 'line',
      sql_query: 'SELECT day, total FROM t',
      visual_config: { x: 'day', y: ['total'], money: [] },
      position: 4,
      width: 3,
      height: 3,
    });
  });
});

describe('defaultHeight', () => {
  it('gives a KPI one row and every other card two', () => {
    expect(defaultHeight('kpi')).toBe(1);
    expect(['line', 'bar', 'area', 'pie', 'table'].map((type) => defaultHeight(type as 'line'))).toEqual([2, 2, 2, 2, 2]);
  });
});
