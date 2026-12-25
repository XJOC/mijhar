import { describe, expect, it } from 'vitest';

import type { Widget } from '../../api/types';
import { moveToTab, nextPosition } from './widgetList';

function widget(id: number, position: number): Widget {
  return {
    id,
    dashboard_id: 1,
    tab_id: null,
    title: `w${String(id)}`,
    chart_type: 'bar',
    sql_query: 'SELECT 1',
    body: null,
    visual_config: { x: 'day', y: ['total'], money: [] },
    position,
    width: 2,
    height: 2,
    col: null,
    row: null,
    project_id: 1,
  };
}

describe('nextPosition', () => {
  it('is 0 for an empty dashboard and after the highest otherwise', () => {
    expect(nextPosition([])).toBe(0);
    expect(nextPosition([widget(1, 5), widget(2, 2)])).toBe(6);
  });
});

function textCard(id: number, kind: 'text' | 'heading', tabId: number | null): Widget {
  return {
    id,
    dashboard_id: 1,
    tab_id: tabId,
    title: '',
    chart_type: kind,
    sql_query: '',
    body: kind === 'text' ? 'ملاحظة' : 'قسم',
    visual_config: { x: null, y: [], money: [] },
    position: 4,
    width: kind === 'text' ? 3 : 4,
    height: kind === 'text' ? 2 : 1,
    col: null,
    row: null,
    project_id: 1,
  };
}

const target = { id: 13, name: 'المدن', position: 2 };

describe('a card moved to another tab', () => {
  it('goes to the end of it, at its own size', () => {
    const change = moveToTab({ ...widget(1, 0), tab_id: 12 }, target, [{ ...widget(5, 3), tab_id: 13 }, { ...widget(6, 7), tab_id: 13 }]);
    expect(change.id).toBe(1);
    expect(change.body).toMatchObject({ tab_id: 13, position: 8, width: 2, height: 2 });
  });

  it('goes to position 0 of an empty tab', () => {
    expect(moveToTab(widget(1, 4), target, []).body.position).toBe(0);
  });

  it('sends the rest of the card as saved', () => {
    expect(moveToTab(widget(2, 1), target, []).body).toEqual({
      title: 'w2',
      chart_type: 'bar',
      sql_query: 'SELECT 1',
      visual_config: { x: 'day', y: ['total'], money: [] },
      position: 0,
      width: 2,
      height: 2,
      project_id: 1,
      tab_id: 13,
      rows_sql: null,
      builder: null,
    });
  });

  it("keeps a card from another project on its project, so a move does not hand it to the dashboard's", () => {
    expect(moveToTab({ ...widget(1, 3), project_id: 2 }, target, []).body).toMatchObject({ project_id: 2 });
  });
});

describe('a text or heading card', () => {
  it('is sent with its text and with no SQL, no project and no axes', () => {
    expect(moveToTab(textCard(7, 'text', 12), target, []).body).toEqual({
      title: '',
      chart_type: 'text',
      sql_query: '',
      body: 'ملاحظة',
      visual_config: { x: null, y: [] },
      position: 0,
      width: 3,
      height: 2,
      tab_id: 13,
    });
  });

  it('keeps a heading across the board and one row high', () => {
    expect(moveToTab(textCard(8, 'heading', 12), target, []).body).toMatchObject({ chart_type: 'heading', body: 'قسم', width: 4, height: 1 });
  });
});
