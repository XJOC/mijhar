import { describe, expect, it } from 'vitest';

import type { ChartType, Widget } from '../../api/types';
import { boardClass, orderWidgets, rowSpanClass, spanClass } from './grid';

const TYPES: readonly ChartType[] = ['kpi', 'progress', 'gauge', 'line', 'area', 'bar', 'pie', 'table', 'hbar', 'combo', 'funnel'];

function widget(id: number, position: number): Widget {
  return {
    id,
    dashboard_id: 1,
    tab_id: null,
    title: `w${String(id)}`,
    chart_type: 'table',
    body: null,
    visual_config: { x: null, y: [], money: [] },
    position,
    width: 2,
    height: 2,
    col: null,
    row: null,
    project_id: 1,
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

  it('keeps a one-wide progress bar and gauge at one of two columns on phones, like a KPI', () => {
    expect(spanClass(1, 'progress')).toBe('col-span-1 max-phone:col-span-1');
    expect(spanClass(1, 'gauge')).toBe('col-span-1 max-phone:col-span-1');
    expect(spanClass(2, 'progress')).toBe('col-span-2 max-phone:col-span-2');
    expect(spanClass(3, 'gauge')).toBe('col-span-3 max-phone:col-span-2');
  });

  it('gives a phone one column only to a one-wide KPI, progress bar or gauge, whatever the type or width', () => {
    for (const type of TYPES) {
      for (const width of [1, 2, 3, 4]) {
        const half = ['kpi', 'progress', 'gauge'].includes(type) && width === 1;
        expect(spanClass(width, type), `${type} ${String(width)}`).toContain(half ? 'max-phone:col-span-1' : 'max-phone:col-span-2');
      }
    }
  });
});

describe('rowSpanClass', () => {
  it('spans as many rows as the height', () => {
    expect([1, 2, 3].map((height) => rowSpanClass(height))).toEqual(['row-span-1', 'row-span-2', 'row-span-3']);
  });

  it('clamps a height outside 1..3', () => {
    expect(rowSpanClass(0)).toBe('row-span-1');
    expect(rowSpanClass(7)).toBe('row-span-3');
    expect(rowSpanClass(2.9)).toBe('row-span-2');
  });

  it('gives a one-row funnel two rows on phones, where it draws as rows', () => {
    expect(rowSpanClass(1, 'funnel')).toBe('row-span-1 max-phone:row-span-2');
    expect(rowSpanClass(2, 'funnel')).toBe('row-span-2');
    expect(rowSpanClass(3, 'funnel')).toBe('row-span-3');
  });

  it('leaves the rows of every other query card the same on phones', () => {
    for (const type of TYPES.filter((item) => item !== 'funnel')) {
      expect(rowSpanClass(1, type), type).toBe('row-span-1');
    }
  });

  it('lets a text card take the height of its text on phones, from one row', () => {
    expect(rowSpanClass(1, 'text')).toBe('row-span-1 max-phone:row-span-1');
    expect(rowSpanClass(3, 'text')).toBe('row-span-3 max-phone:row-span-1');
  });
});

describe('boardClass', () => {
  it('draws seams for a seamed board and gaps for a spaced one', () => {
    expect(boardClass('seamed')).toContain('gap-px');
    expect(boardClass('seamed')).toContain('border-seam');
    expect(boardClass('spaced')).toContain('gap-3');
    expect(boardClass('spaced')).not.toContain('border');
  });

  it('keeps every row at the board unit on phones unless a text card needs the room', () => {
    expect(boardClass('seamed')).not.toContain('minmax');
    for (const layout of ['seamed', 'spaced'] as const) {
      expect(boardClass(layout, { fitText: true })).toContain('max-phone:auto-rows-[minmax(var(--board-row),auto)]');
    }
  });
});
