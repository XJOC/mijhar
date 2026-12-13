import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiGet, apiSend } from '../../../api/client';
import type { Widget } from '../../../api/types';
import { resizedArrangement, settleSize } from './resize';

vi.mock('../../../api/client', () => ({ apiGet: vi.fn(), apiSend: vi.fn() }));

function card(id: number, col: number | null, row: number | null, width = 2, height = 1, chart: Widget['chart_type'] = 'kpi', tab: number | null = null): Widget {
  return { id, dashboard_id: 3, tab_id: tab, title: `w${String(id)}`, chart_type: chart, body: null, visual_config: { x: null, y: [], money: [] }, position: id, width, height, col, row, project_id: 1 };
}

const ARRANGED = [card(1, 1, 1), card(2, 3, 1), card(3, 1, 2)];

describe('resizedArrangement', () => {
  it('moves what a larger card covers, and answers every card of the tab', () => {
    expect(resizedArrangement(ARRANGED, 1, { width: 24, height: 1 })).toEqual({
      tab_id: null,
      widgets: [
        { id: 1, col: 1, row: 1, width: 24, height: 1 },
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
    expect(resizedArrangement([card(1, null, null)], 1, { width: 24, height: 2 })).toBeNull();
    expect(resizedArrangement(ARRANGED, 1, { width: 2, height: 1 })).toBeNull();
    expect(resizedArrangement([card(1, 1, 1, 24, 1, 'heading')], 1, { width: 2, height: 2 })).toBeNull();
    expect(resizedArrangement(ARRANGED, 99, { width: 24, height: 1 })).toBeNull();
  });
});

describe('settleSize', () => {
  beforeEach(() => vi.resetAllMocks());

  it('places the cards as the dashboard is now, not as the page read it', async () => {
    // Someone else moved card 3 up beside card 1 after this page was opened.
    vi.mocked(apiGet).mockResolvedValue({ widgets: [card(1, 1, 1), card(3, 3, 1)] });
    await settleSize(3, ARRANGED, 1, { width: 24, height: 1 });
    expect(apiSend).toHaveBeenCalledWith('PUT', '/admin/dashboards/3/arrangement', {
      tab_id: null,
      widgets: [
        { id: 1, col: 1, row: 1, width: 24, height: 1 },
        { id: 3, col: 1, row: 2, width: 2, height: 1 },
      ],
    });
  });

  it('asks for nothing when the size stays as it was', async () => {
    await settleSize(3, ARRANGED, 1, { width: 2, height: 1 });
    expect(apiGet).not.toHaveBeenCalled();
    expect(apiSend).not.toHaveBeenCalled();
  });
});
