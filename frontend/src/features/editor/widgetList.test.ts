import { describe, expect, it } from 'vitest';

import type { Widget } from '../../api/types';
import { moveToTab, moveWidget, nextPosition, toWidgetUpdate } from './widgetList';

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

describe('moveWidget', () => {
  it('swaps two neighbours and sends only the ones whose position changed', () => {
    const changes = moveWidget([widget(1, 0), widget(2, 1), widget(3, 2)], 2, -1);
    expect(changes.map((change) => [change.id, change.body.position])).toEqual([
      [3, 1],
      [2, 2],
    ]);
  });

  it('renumbers repeated positions', () => {
    const changes = moveWidget([widget(1, 0), widget(2, 0), widget(3, 0)], 0, 1);
    expect(changes.map((change) => [change.id, change.body.position])).toEqual([
      [1, 1],
      [3, 2],
    ]);
  });

  it('does nothing past either end', () => {
    const widgets = [widget(1, 0), widget(2, 1)];
    expect(moveWidget(widgets, 0, -1)).toEqual([]);
    expect(moveWidget(widgets, 1, 1)).toEqual([]);
  });

  it('sends the rest of the widget unchanged', () => {
    const [change] = moveWidget([widget(1, 0), widget(2, 1)], 0, 1);
    expect(change?.body).toEqual({
      title: 'w2',
      chart_type: 'bar',
      sql_query: 'SELECT 1',
      visual_config: { x: 'day', y: ['total'], money: [] },
      position: 0,
      width: 2,
      height: 2,
      project_id: 1,
      tab_id: null,
      rows_sql: null,
      builder: null,
    });
  });
});

describe('toWidgetUpdate', () => {
  it('changes the width only', () => {
    const body = toWidgetUpdate(widget(1, 3), { width: 4 });
    expect([body.width, body.height, body.position]).toEqual([4, 2, 3]);
  });

  it("keeps a card from another project on its project, so resizing does not move it to the dashboard's", () => {
    expect(toWidgetUpdate({ ...widget(1, 3), project_id: 2 }, { width: 4 })).toMatchObject({ project_id: 2 });
  });

  it('changes the height only', () => {
    const body = toWidgetUpdate(widget(1, 3), { height: 3 });
    expect([body.width, body.height, body.position]).toEqual([2, 3, 3]);
  });
});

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

describe('a card on a tab', () => {
  it('keeps its tab when it is resized or moved, because a PUT without one is refused on a dashboard with tabs', () => {
    const onTab = { ...widget(1, 0), tab_id: 12 };
    expect(toWidgetUpdate(onTab, { width: 3 })).toMatchObject({ tab_id: 12, width: 3 });
    expect(moveWidget([onTab, { ...widget(2, 1), tab_id: 12 }], 0, 1).map((change) => change.body.tab_id)).toEqual([12, 12]);
  });

  it('goes to the end of another tab with that tab and the next position there', () => {
    const target = { id: 13, name: 'المدن', position: 2 };
    const change = moveToTab({ ...widget(1, 0), tab_id: 12 }, target, [{ ...widget(5, 3), tab_id: 13 }, { ...widget(6, 7), tab_id: 13 }]);
    expect(change.id).toBe(1);
    expect(change.body).toMatchObject({ tab_id: 13, position: 8, width: 2, height: 2 });
  });

  it('goes to position 0 of an empty tab', () => {
    expect(moveToTab(widget(1, 4), { id: 13, name: 'فارغ', position: 2 }, []).body.position).toBe(0);
  });
});

describe('a text or heading card', () => {
  it('is sent with its text and with no SQL, no project and no axes', () => {
    expect(toWidgetUpdate(textCard(7, 'text', 12), { width: 4 })).toEqual({
      title: '',
      chart_type: 'text',
      sql_query: '',
      body: 'ملاحظة',
      visual_config: { x: null, y: [] },
      position: 4,
      width: 4,
      height: 2,
      tab_id: 12,
    });
  });

  it('keeps a heading across the board and one row high', () => {
    expect(toWidgetUpdate(textCard(8, 'heading', null), { position: 1 })).toMatchObject({
      chart_type: 'heading',
      body: 'قسم',
      width: 4,
      height: 1,
      position: 1,
      tab_id: null,
    });
  });
});
