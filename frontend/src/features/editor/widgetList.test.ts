import { describe, expect, it } from 'vitest';

import type { Widget } from '../../api/types';
import { moveWidget, nextPosition, toWidgetUpdate } from './widgetList';

function widget(id: number, position: number): Widget {
  return {
    id,
    dashboard_id: 1,
    title: `w${String(id)}`,
    chart_type: 'bar',
    sql_query: 'SELECT 1',
    visual_config: { x: 'day', y: ['total'], money: [] },
    position,
    width: 2,
    height: 2,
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
    });
  });
});

describe('toWidgetUpdate', () => {
  it('changes the width only', () => {
    const body = toWidgetUpdate(widget(1, 3), { width: 4 });
    expect([body.width, body.height, body.position]).toEqual([4, 2, 3]);
  });

  it("keeps a card from another project on its project, so resizing does not move it to the dashboard's", () => {
    expect(toWidgetUpdate({ ...widget(1, 3), project_id: 2 }, { width: 4 }).project_id).toBe(2);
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
