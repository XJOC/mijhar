import { describe, expect, it } from 'vitest';

import type { Widget } from '../../api/types';
import { defaultHeight, emptyWidget, toNewWidget, toWidgetBody, validateWidget, widgetToForm, withType } from './widgetInput';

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
  project_id: 2,
};

const EMPTY_WIDGET = emptyWidget(1);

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

describe('emptyWidget', () => {
  it('starts with the default width and the height of its type', () => {
    expect(EMPTY_WIDGET.width).toBe(2);
    expect(EMPTY_WIDGET.height).toBe(defaultHeight(EMPTY_WIDGET.chart_type));
  });

  it("starts on the dashboard's project", () => {
    expect(emptyWidget(5).project_id).toBe(5);
  });
});

describe('widgetToForm', () => {
  it("opens a saved card on its own project, not the dashboard's", () => {
    expect(widgetToForm(saved).project_id).toBe(2);
  });
});

describe('toNewWidget', () => {
  it('goes after the last widget with the chosen width and height, SQL as written', () => {
    const form = { ...EMPTY_WIDGET, title: ' Count ', sql_query: '  SELECT 1\n', width: 4, height: 1 };
    expect(toNewWidget(3, form, [saved])).toEqual({
      dashboard_id: 3,
      title: 'Count',
      chart_type: 'table',
      sql_query: '  SELECT 1\n',
      visual_config: { x: null, y: [], money: [] },
      position: 5,
      width: 4,
      height: 1,
      project_id: 1,
    });
  });
});

describe('toWidgetBody', () => {
  it('keeps the saved position and sends the chosen width and height', () => {
    const form = { ...widgetToForm(saved), chart_type: 'line' as const, width: 1, height: 2 };
    expect(toWidgetBody(saved, form)).toEqual({
      title: 'Sales',
      chart_type: 'line',
      sql_query: 'SELECT day, total FROM t',
      visual_config: { x: 'day', y: ['total'], money: [] },
      position: 4,
      width: 1,
      height: 2,
      project_id: 2,
    });
  });

  it('sends the project the admin picked', () => {
    expect(toWidgetBody(saved, { ...widgetToForm(saved), project_id: 3 }).project_id).toBe(3);
  });

  it('sends the saved width and height when they were not changed', () => {
    const body = toWidgetBody(saved, widgetToForm(saved));
    expect([body.width, body.height]).toEqual([3, 3]);
  });
});

describe('defaultHeight', () => {
  it('gives a KPI one row and every other card two', () => {
    expect(defaultHeight('kpi')).toBe(1);
    expect(['line', 'bar', 'area', 'pie', 'table'].map((type) => defaultHeight(type as 'line'))).toEqual([2, 2, 2, 2, 2]);
  });
});

describe('withType', () => {
  const lineForm = { ...widgetToForm(saved), visual_config: { x: 'day', y: ['total', 'fees'], money: ['fees'] } };

  it('keeps one value column for a pie, the first', () => {
    expect(withType(lineForm, 'pie', false).visual_config).toEqual({ x: 'day', y: ['total'], money: ['fees'] });
    expect(withType(lineForm, 'bar', false).visual_config.y).toEqual(['total', 'fees']);
  });

  it('moves a new card to the height of its type while the height is still the default', () => {
    expect(withType(EMPTY_WIDGET, 'kpi', true).height).toBe(1);
    expect(withType({ ...EMPTY_WIDGET, chart_type: 'kpi', height: 1 }, 'line', true).height).toBe(2);
  });

  it('keeps a height the admin picked, and the height of a saved card', () => {
    expect(withType({ ...EMPTY_WIDGET, height: 3 }, 'kpi', true).height).toBe(3);
    expect(withType(lineForm, 'kpi', false).height).toBe(3);
  });
});
