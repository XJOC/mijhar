import { describe, expect, it } from 'vitest';

import type { DashboardView, Widget } from '../../api/types';
import { cardStep } from './useCardFocus';

const widget = (id: number, tabId: number | null) => ({ id, tab_id: tabId }) as Widget;
const TABS = [
  { id: 5, name: 'نظرة عامة', position: 0 },
  { id: 6, name: 'المدن', position: 1 },
];
const tabbed = { filters: [], tabs: TABS, widgets: [widget(1, 5), widget(2, 6)] } satisfies Pick<DashboardView, 'filters' | 'tabs' | 'widgets'>;

function step(search: string, dashboard: Parameters<typeof cardStep>[0] = tabbed) {
  const next = cardStep(dashboard, new URLSearchParams(search));
  return next === null ? null : { ...next, params: next.params.toString() };
}

describe('a card named in the address', () => {
  it('opens its tab first, keeping the filters', () => {
    expect(step('city=x&card=2')).toEqual({ kind: 'tab', params: 'city=x&card=2&tab=6' });
    expect(step('tab=6&card=1')).toEqual({ kind: 'tab', params: 'tab=5&card=1' });
  });

  it('is focused on its own tab, and leaves the address', () => {
    expect(step('card=1')).toEqual({ kind: 'focus', cardId: 1, params: '' });
    expect(step('tab=6&card=2&city=x')).toEqual({ kind: 'focus', cardId: 2, params: 'tab=6&city=x' });
    expect(step('card=3', { filters: [], tabs: [], widgets: [widget(3, null)] })).toEqual({ kind: 'focus', cardId: 3, params: '' });
  });

  it('only leaves the address when the dashboard has no such card', () => {
    expect(step('card=99')).toEqual({ kind: 'focus', cardId: null, params: '' });
  });

  it('is nothing without the name, or when a filter has it', () => {
    expect(step('tab=6')).toBeNull();
    const filtered = { ...tabbed, filters: [{ name: 'card', label: '', kind: 'text' as const, multiple: false, allowed_values: [] }] };
    expect(step('card=2', filtered)).toBeNull();
  });
});
