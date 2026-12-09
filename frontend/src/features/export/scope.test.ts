import { expect, test } from 'vitest';

import type { Widget } from '../../api/types';
import { countScope, exportScope } from './scope';

function widget(id: number, tabId: number | null, type: Widget['chart_type'] = 'bar', position = id): Widget {
  return {
    id, dashboard_id: 1, tab_id: tabId, title: `w${String(id)}`, chart_type: type, body: null,
    visual_config: { x: null, y: [], money: [] }, position, width: 1, height: 1, col: null, row: null, project_id: 1,
  };
}
const tabs = [{ id: 10, name: 'A', position: 0 }, { id: 11, name: 'B', position: 1 }];

test('a dashboard without tabs is one entry holding every card in board order', () => {
  const scope = exportScope({ tabs: [], widgets: [widget(2, null, 'bar', 5), widget(1, null, 'bar', 2)] }, null);
  expect(scope).toHaveLength(1);
  expect(scope[0]?.tab).toBeNull();
  expect(scope[0]?.widgets.map((card) => card.id)).toEqual([1, 2]);
});

test('every tab is taken in tab order, each with its own cards', () => {
  const scope = exportScope({ tabs, widgets: [widget(1, 11), widget(2, 10), widget(3, 10)] }, null);
  expect(scope.map((entry) => [entry.tab?.name, entry.widgets.map((card) => card.id)])).toEqual([['A', [2, 3]], ['B', [1]]]);
});

test('the open tab alone is taken when its id is given', () => {
  const scope = exportScope({ tabs, widgets: [widget(1, 11), widget(2, 10)] }, 11);
  expect(scope.map((entry) => entry.tab?.id)).toEqual([11]);
});

test('text and heading cards are not counted as query cards', () => {
  const scope = exportScope({ tabs, widgets: [widget(1, 10), widget(2, 10, 'text'), widget(3, 10, 'heading'), widget(4, 11, 'text')] }, null);
  expect(countScope(scope)).toEqual({ queries: 1, tabs: 2 });
});
