import { describe, expect, it } from 'vitest';

import type { Widget } from '../../api/types';
import { arrangedRow, editedRow } from './boardRow';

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
    const widgets = [widget(1, 6), widget(2, 18), widget(3, 6)];
    expect(shape(widgets, 2, 12)).toEqual(['1:6', '*:12', '3:6']);
  });

  it('gives a card 24 columns wide a row of its own', () => {
    const widgets = [widget(1, 6), widget(2, 12), widget(3, 6), widget(4, 12)];
    expect(shape(widgets, 2, 24)).toEqual(['*:24']);
  });

  it('moves a card that no longer fits down to a new row, with the cards after it', () => {
    const widgets = [widget(1, 12), widget(2, 6), widget(3, 6)];
    expect(shape(widgets, 2, 18)).toEqual(['*:18', '3:6']);
  });

  it('adds a new card at the end of the last row when it fits there', () => {
    const widgets = [widget(1, 24), widget(2, 6), widget(3, 6)];
    expect(shape(widgets, null, 12)).toEqual(['2:6', '3:6', '*:12']);
  });

  it('walks the cards by position, then id, as the board does', () => {
    const widgets = [widget(5, 6, 2), widget(4, 6, 0), widget(6, 6, 0)];
    expect(shape(widgets, 6, 12)).toEqual(['4:6', '*:12', '5:6']);
  });

  it('ignores height', () => {
    const tall = { ...widget(1, 6), height: 3 };
    expect(shape([tall, widget(2, 6)], 2, 6)).toEqual(['1:6', '*:6']);
  });
});

describe('arrangedRow', () => {
  const at = (id: number, col: number, row: number, width: number): Widget => ({ ...widget(id, width), col, row });
  const cells = (editedId: number | null, width: number) =>
    arrangedRow([at(1, 1, 1, 6), at(2, 13, 1, 6), at(3, 1, 3, 24)], editedId, width).map((cell) =>
      cell.gap === true ? `gap:${String(cell.width)}` : `${cell.widget === null ? '*' : String(cell.widget.id)}:${String(cell.width)}`,
    );

  it('draws the saved row, with its gaps, around the card at its new width', () => {
    expect(cells(1, 6)).toEqual(['*:6', 'gap:6', '2:6']);
    expect(cells(1, 12)).toEqual(['*:12', '2:6']);
  });

  it('shows what stays beside the card once the ones it covers have moved', () => {
    expect(cells(1, 18)).toEqual(['*:18', '2:6']);
    expect(cells(1, 24)).toEqual(['*:24']);
  });

  it('gives a new card the row of its own it will get', () => {
    expect(cells(null, 12)).toEqual(['*:12']);
  });
});
