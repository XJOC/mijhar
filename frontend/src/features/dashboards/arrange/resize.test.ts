import { describe, expect, it } from 'vitest';

import type { Widget } from '../../../api/types';
import { resizedArrangement } from './resize';

function card(id: number, col: number | null, row: number | null, width = 2, height = 1, chart: Widget['chart_type'] = 'kpi', tab: number | null = null): Widget {
  return { id, dashboard_id: 3, tab_id: tab, title: `w${String(id)}`, chart_type: chart, body: null, visual_config: { x: null, y: [], money: [] }, position: id, width, height, col, row, project_id: 1 };
}

const ARRANGED = [card(1, 1, 1), card(2, 3, 1), card(3, 1, 2)];

describe('resizedArrangement', () => {
  it('moves what a larger card covers, and answers every card of the tab', () => {
    expect(resizedArrangement(ARRANGED, 1, { width: 4, height: 1 })).toEqual({
      tab_id: null,
      widgets: [
        { id: 1, col: 1, row: 1, width: 4, height: 1 },
        { id: 2, col: 3, row: 2, width: 2, height: 1 },
        { id: 3, col: 1, row: 2, width: 2, height: 1 },
      ],
    });
  });

  it('keeps to the cards of its own tab', () => {
    const tabbed = [card(1, 1, 1, 2, 1, 'kpi', 7), card(2, null, null, 2, 1, 'kpi', 8)];
    expect(resizedArrangement(tabbed, 1, { width: 3, height: 1 })?.widgets).toHaveLength(1);
  });

  it('is not needed for a card of an unarranged tab, an unchanged size, or a stored heading', () => {
    expect(resizedArrangement([card(1, null, null)], 1, { width: 4, height: 2 })).toBeNull();
    expect(resizedArrangement(ARRANGED, 1, { width: 2, height: 1 })).toBeNull();
    expect(resizedArrangement([card(1, 1, 1, 4, 1, 'heading')], 1, { width: 2, height: 2 })).toBeNull();
    expect(resizedArrangement(ARRANGED, 99, { width: 4, height: 1 })).toBeNull();
  });
});
