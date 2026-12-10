import { describe, expect, it } from 'vitest';

import type { Widget } from '../../api/types';
import { editedRow } from './boardRow';

function widget(id: number, width: number, position = id): Widget {
  return {
    id,
    dashboard_id: 1,
    tab_id: null,
    title: `w${String(id)}`,
    chart_type: 'line',
    sql_query: 'SELECT 1',
    body: null,
    visual_config: { x: null, y: [], money: [] },
    position,
    width,
    height: 2,
    col: null,
    row: null,
    project_id: 1,
  };
}

/** The row as "id:width", the edited card as "*:width". */
function shape(widgets: readonly Widget[], editedId: number | null, width: number): string[] {
  return editedRow(widgets, editedId, width).map((cell) => `${cell.widget === null ? '*' : String(cell.widget.id)}:${String(cell.width)}`);
}

describe('editedRow', () => {
  it('puts a card that fits beside its two neighbours, at its new width', () => {
    const widgets = [widget(1, 1), widget(2, 3), widget(3, 1)];
    expect(shape(widgets, 2, 2)).toEqual(['1:1', '*:2', '3:1']);
  });

  it('gives a card four columns wide a row of its own', () => {
    const widgets = [widget(1, 1), widget(2, 2), widget(3, 1), widget(4, 2)];
    expect(shape(widgets, 2, 4)).toEqual(['*:4']);
  });

  it('moves a card that no longer fits down to a new row, with the cards after it', () => {
    const widgets = [widget(1, 2), widget(2, 1), widget(3, 1)];
    expect(shape(widgets, 2, 3)).toEqual(['*:3', '3:1']);
  });

  it('adds a new card at the end of the last row when it fits there', () => {
    const widgets = [widget(1, 4), widget(2, 1), widget(3, 1)];
    expect(shape(widgets, null, 2)).toEqual(['2:1', '3:1', '*:2']);
  });

  it('walks the cards by position, then id, as the board does', () => {
    const widgets = [widget(5, 1, 2), widget(4, 1, 0), widget(6, 1, 0)];
    expect(shape(widgets, 6, 2)).toEqual(['4:1', '*:2', '5:1']);
  });

  it('ignores height', () => {
    const tall = { ...widget(1, 1), height: 3 };
    expect(shape([tall, widget(2, 1)], 2, 1)).toEqual(['1:1', '*:1']);
  });
});
