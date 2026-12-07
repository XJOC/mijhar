import { describe, expect, it } from 'vitest';

import type { Widget } from '../../api/types';
import { orderWidgets, spanClass } from './grid';

function widget(id: number, position: number): Widget {
  return {
    id,
    dashboard_id: 1,
    title: `w${String(id)}`,
    chart_type: 'table',
    visual_config: { x: null, y: [] },
    position,
    width: 2,
    height: 2,
  };
}

describe('orderWidgets', () => {
  it('orders by position, then by id', () => {
    const ordered = orderWidgets([widget(3, 1), widget(1, 2), widget(2, 1), widget(4, 0)]);
    expect(ordered.map((w) => w.id)).toEqual([4, 2, 3, 1]);
  });

  it('leaves the input untouched', () => {
    const input = [widget(2, 1), widget(1, 0)];
    orderWidgets(input);
    expect(input.map((w) => w.id)).toEqual([2, 1]);
  });
});

describe('spanClass', () => {
  it('spans as many of four columns as the width', () => {
    expect([1, 2, 3, 4].map((width) => spanClass(width, 'line'))).toEqual([
      'col-span-1 max-phone:col-span-2',
      'col-span-2 max-phone:col-span-2',
      'col-span-3 max-phone:col-span-2',
      'col-span-4 max-phone:col-span-2',
    ]);
  });

  it('keeps a one-wide KPI at one of two columns on phones', () => {
    expect(spanClass(1, 'kpi')).toBe('col-span-1 max-phone:col-span-1');
    expect(spanClass(2, 'kpi')).toBe('col-span-2 max-phone:col-span-2');
  });

  it('clamps a width outside 1..4', () => {
    expect(spanClass(0, 'table')).toBe('col-span-1 max-phone:col-span-2');
    expect(spanClass(9, 'table')).toBe('col-span-4 max-phone:col-span-2');
  });
});
