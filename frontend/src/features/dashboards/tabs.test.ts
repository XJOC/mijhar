import { describe, expect, it } from 'vitest';

import type { Tab, Widget } from '../../api/types';
import { boardSegments, hasTabs, nextTabIndex, openTabLink, resolveOpenTab, runningCards, tabWidgets, withOpenTab } from './tabs';

const tabs: Tab[] = [
  { id: 11, name: 'نظرة عامة', position: 0 },
  { id: 12, name: 'المدن', position: 1 },
  { id: 13, name: 'ملاحظات', position: 2 },
];

function card(id: number, tabId: number | null, kind: Widget['chart_type'] = 'table'): Widget {
  const text = kind === 'text' || kind === 'heading';
  return {
    id,
    dashboard_id: 3,
    tab_id: tabId,
    title: text ? '' : `w${String(id)}`,
    chart_type: kind,
    body: text ? `body ${String(id)}` : null,
    visual_config: { x: null, y: [], money: [] },
    position: id,
    width: kind === 'heading' ? 4 : 2,
    height: 1,
    col: null,
    row: null,
    project_id: 1,
  };
}

describe('hasTabs', () => {
  it('is true from two tabs, which is the only way a dashboard has them', () => {
    expect(hasTabs([])).toBe(false);
    expect(hasTabs(tabs.slice(0, 1))).toBe(false);
    expect(hasTabs(tabs)).toBe(true);
  });
});

describe('resolveOpenTab', () => {
  it('has no tab on a dashboard without tabs, and no notice', () => {
    expect(resolveOpenTab([], null)).toEqual({ tab: null, missing: false });
    expect(resolveOpenTab([], '12')).toEqual({ tab: null, missing: false });
  });

  it('opens the first tab when the link names none', () => {
    expect(resolveOpenTab(tabs, null)).toEqual({ tab: tabs[0], missing: false });
  });

  it('opens the tab the link names', () => {
    expect(resolveOpenTab(tabs, '12')).toEqual({ tab: tabs[1], missing: false });
  });

  it('opens the first tab with the notice for a tab that is gone or not a number', () => {
    for (const param of ['99', 'abc', '', '1.5', '-1', '12abc']) {
      expect(resolveOpenTab(tabs, param)).toEqual({ tab: tabs[0], missing: true });
    }
  });
});

describe('the open tab in the address', () => {
  it('writes the tab beside the filter values and replaces an earlier one', () => {
    const params = new URLSearchParams('city=Riyadh&tab=11');
    const next = withOpenTab(params, tabs[2] as Tab);
    expect(next.get('tab')).toBe('13');
    expect(next.getAll('city')).toEqual(['Riyadh']);
    expect(params.get('tab')).toBe('11');
  });

  it('puts the tab into a link that was copied before any tab was chosen', () => {
    expect(openTabLink('https://mijhar.test/dashboards/3?city=Riyadh', tabs[1] as Tab)).toBe(
      'https://mijhar.test/dashboards/3?city=Riyadh&tab=12',
    );
    expect(openTabLink('https://mijhar.test/dashboards/3?tab=11', tabs[1] as Tab)).toBe('https://mijhar.test/dashboards/3?tab=12');
  });
});

describe('tabWidgets', () => {
  const widgets = [card(1, 11), card(2, 12), card(3, 11, 'text'), card(4, 13, 'heading')];

  it("keeps the open tab's cards in their order", () => {
    expect(tabWidgets(widgets, tabs[0] as Tab).map((widget) => widget.id)).toEqual([1, 3]);
    expect(tabWidgets(widgets, tabs[1] as Tab).map((widget) => widget.id)).toEqual([2]);
  });

  it('keeps every card of a dashboard without tabs', () => {
    expect(tabWidgets(widgets, null).map((widget) => widget.id)).toEqual([1, 2, 3, 4]);
  });
});

describe('runningCards', () => {
  it('is true when at least one card runs a query, so a text-only tab shows no refresh', () => {
    expect(runningCards([card(1, 11, 'text'), card(2, 11, 'heading')])).toEqual([]);
    expect(runningCards([card(1, 11, 'text'), card(2, 11, 'kpi')])).toEqual([2]);
    expect(runningCards([])).toEqual([]);
  });
});

describe('boardSegments', () => {
  const ids = (widgets: readonly Widget[]) => widgets.map((widget) => widget.id);

  it('breaks the board at a heading: the cards before close one segment and the cards after open another', () => {
    const segments = boardSegments([card(1, 11), card(2, 11), card(3, 11, 'heading'), card(4, 11), card(5, 11, 'text')]);
    expect(segments.map((segment) => (segment.kind === 'heading' ? ['heading', segment.widget.id] : ['cards', ...ids(segment.widgets)]))).toEqual([
      ['cards', 1, 2],
      ['heading', 3],
      ['cards', 4, 5],
    ]);
  });

  it('makes no empty segment for a heading that opens, closes, or follows another heading', () => {
    const segments = boardSegments([card(1, 11, 'heading'), card(2, 11, 'heading'), card(3, 11), card(4, 11, 'heading')]);
    expect(segments.map((segment) => segment.kind)).toEqual(['heading', 'heading', 'cards', 'heading']);
  });

  it('is one segment when there is no heading, and none when there is no card', () => {
    expect(boardSegments([card(1, 11), card(2, 11)])).toHaveLength(1);
    expect(boardSegments([])).toEqual([]);
  });
});

describe('nextTabIndex', () => {
  it('goes toward the inline end on ArrowLeft in a right-to-left page, and wraps', () => {
    expect(nextTabIndex('ArrowLeft', 0, 3, true)).toBe(1);
    expect(nextTabIndex('ArrowLeft', 2, 3, true)).toBe(0);
    expect(nextTabIndex('ArrowRight', 0, 3, true)).toBe(2);
    expect(nextTabIndex('ArrowRight', 2, 3, true)).toBe(1);
  });

  it('reads the arrows the other way round in a left-to-right page', () => {
    expect(nextTabIndex('ArrowRight', 0, 3, false)).toBe(1);
    expect(nextTabIndex('ArrowLeft', 0, 3, false)).toBe(2);
  });

  it('jumps to the ends with Home and End, and leaves every other key alone', () => {
    expect(nextTabIndex('Home', 2, 3, true)).toBe(0);
    expect(nextTabIndex('End', 0, 3, true)).toBe(2);
    expect(nextTabIndex('Enter', 0, 3, true)).toBeNull();
    expect(nextTabIndex(' ', 0, 3, true)).toBeNull();
    expect(nextTabIndex('ArrowDown', 0, 3, true)).toBeNull();
  });
});
