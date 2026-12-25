import { describe, expect, it } from 'vitest';

import type { ChartType, Widget } from '../../api/types';
import { aloneOnPhone, boardClass, boardPlaces, growsOnPhone, orderWidgets, placedProps, rowSpanClass, spanClass } from './grid';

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
    width: 12,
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
  it('spans as many of 24 columns as the width', () => {
    expect([1, 2, 3, 4].map((width) => spanClass(width, 'line'))).toEqual([
      'col-span-1 max-phone:col-span-2 phone:@max-[720px]/board:col-span-24',
      'col-span-2 max-phone:col-span-2 phone:@max-[720px]/board:col-span-24',
      'col-span-3 max-phone:col-span-2 phone:@max-[720px]/board:col-span-24',
      'col-span-4 max-phone:col-span-2 phone:@max-[720px]/board:col-span-24',
    ]);
  });

  it('keeps a compact KPI at one of two columns on phones', () => {
    expect(spanClass(6, 'kpi')).toBe('col-span-6 max-phone:col-span-1 phone:@max-[720px]/board:col-span-12');
    expect(spanClass(12, 'kpi')).toBe('col-span-12 max-phone:col-span-2 phone:@max-[720px]/board:col-span-24');
  });

  it('gives a comparison of periods the whole row of a phone, for its sentences', () => {
    const period = { from: 'from', to: 'to', time_zone: 'Asia/Riyadh', coverage_start: '2025-01-01', coverage_end: '2026-12-25', comparison: 'previous' } as const;
    expect(spanClass(8, 'kpi', { period })).toBe('col-span-8 max-phone:col-span-2 phone:@max-[720px]/board:col-span-12');
    expect(spanClass(8, 'kpi', {})).toBe('col-span-8 max-phone:col-span-1 phone:@max-[720px]/board:col-span-12');
  });

  it('clamps a width outside 1..24', () => {
    expect(spanClass(0, 'table')).toBe('col-span-1 max-phone:col-span-2 phone:@max-[720px]/board:col-span-24');
    expect(spanClass(25, 'table')).toBe('col-span-24 max-phone:col-span-2 phone:@max-[720px]/board:col-span-24');
  });

  it('keeps a compact progress bar and gauge at one of two columns on phones, like a KPI', () => {
    expect(spanClass(6, 'progress')).toBe('col-span-6 max-phone:col-span-1 phone:@max-[720px]/board:col-span-12');
    expect(spanClass(6, 'gauge')).toBe('col-span-6 max-phone:col-span-1 phone:@max-[720px]/board:col-span-12');
    expect(spanClass(12, 'progress')).toBe('col-span-12 max-phone:col-span-2 phone:@max-[720px]/board:col-span-24');
    expect(spanClass(18, 'gauge')).toBe('col-span-18 max-phone:col-span-2 phone:@max-[720px]/board:col-span-24');
  });

  it('gives a phone one column only to a compact KPI, progress bar or gauge, whatever the type or width', () => {
    for (const type of TYPES) {
      for (let width = 1; width <= 24; width += 1) {
        const half = ['kpi', 'progress', 'gauge'].includes(type) && width <= 8;
        expect(spanClass(width, type), `${type} ${String(width)}`).toContain(half ? 'max-phone:col-span-1' : 'max-phone:col-span-2');
      }
    }
  });
});

describe('aloneOnPhone', () => {
  const card = (id: number, chart_type: Widget['chart_type'], width = 6, height = 1): Widget => ({ ...widget(id, id), chart_type, width, height });
  const alone = (cards: Widget[]) => [...aloneOnPhone(cards)];

  it('names the last of an odd number of half cards that stand together', () => {
    expect(alone([card(1, 'kpi'), card(2, 'kpi'), card(3, 'kpi'), card(4, 'bar', 12)])).toEqual([3]);
    expect(alone([card(1, 'line', 24), card(2, 'kpi'), card(3, 'heading', 24), card(4, 'gauge')])).toEqual([2, 4]);
  });

  it('names none where they come in pairs', () => {
    expect(alone([card(1, 'kpi'), card(2, 'kpi'), card(3, 'bar', 12), card(4, 'kpi'), card(5, 'progress')])).toEqual([]);
  });

  it('leaves cards of different heights as they are, which may fill the gap between them', () => {
    expect(alone([card(1, 'kpi', 6, 2), card(2, 'kpi'), card(3, 'kpi')])).toEqual([]);
  });

  it('gives the one it names the whole row of a phone, and leaves a wider board as it was', () => {
    expect(spanClass(6, 'kpi', undefined, true)).toBe('col-span-6 max-phone:col-span-2 phone:@max-[720px]/board:col-span-12');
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
    expect(boardClass('seamed')).toContain('grid-cols-24');
    expect(boardClass('seamed')).toContain('gap-px');
    expect(boardClass('seamed')).toContain('border-seam');
    expect(boardClass('spaced')).toContain('gap-3');
    expect(boardClass('spaced')).not.toContain('border');
  });

  it('keeps every row at the board unit on phones unless a card sizes to its words', () => {
    expect(boardClass('seamed')).not.toContain('minmax');
    for (const layout of ['seamed', 'spaced'] as const) {
      expect(boardClass(layout, { fit: true })).toContain('max-phone:auto-rows-[minmax(var(--board-row),auto)]');
    }
  });

  it('lets a text card and the figure cards grow on phones, and no card that fills its rows', () => {
    for (const chart_type of ['text', 'kpi', 'progress', 'gauge'] as const) {
      expect(growsOnPhone({ chart_type })).toBe(true);
    }
    for (const chart_type of ['line', 'bar', 'pie', 'table', 'hbar', 'combo', 'funnel', 'area', 'heading'] as const) {
      expect(growsOnPhone({ chart_type })).toBe(false);
    }
  });
});

describe('boardPlaces', () => {
  const at = (id: number, chart_type: Widget['chart_type'], col: number | null, row: number | null) => ({ id, chart_type, col, row });

  it('gives an unarranged tab no places, so its board flows as before', () => {
    expect(boardPlaces([at(1, 'kpi', null, null), at(2, 'kpi', 2, 1)]).size).toBe(0);
    expect(placedProps(undefined)).toEqual({ className: '', style: undefined });
  });

  it('places each card on its own board, whose rows count from the heading above it', () => {
    const places = boardPlaces([at(1, 'kpi', 3, 1), at(2, 'heading', 1, 3), at(3, 'table', 2, 5)]);
    expect([...places]).toEqual([
      [1, { col: 3, row: 1 }],
      [3, { col: 2, row: 2 }],
    ]);
  });

  it('keeps narrow reading boards in flow even with saved coordinates', () => {
    expect(boardClass('seamed', { fit: false })).toContain('@container/board');
    expect(boardClass('seamed')).not.toContain('@container/board');
    const placed = placedProps({ col: 17, row: 4 });
    expect(placed.className).toContain('phone:@max-[720px]/board:row-start-auto');
    expect(placed.className).toContain('phone:@max-[720px]/board:col-start-auto');
    expect(spanClass(8, 'kpi')).toContain('phone:@max-[720px]/board:col-span-12');
  });

  it('holds the column and row for screens above 760px only', () => {
    const placed = placedProps({ col: 2, row: 3 });
    expect(placed.className).toContain('phone:col-start-(--card-col)');
    expect(placed.className).toContain('phone:row-start-(--card-row)');
    expect(placed.style).toEqual({ '--card-col': 2, '--card-row': 3 });
  });
});
