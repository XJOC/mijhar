import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { act, createRef, useImperativeHandle, type Ref } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { DashboardView, Widget } from '../../../api/types';
import { t } from '../../../i18n';
import { orderWidgets } from '../grid';
import { mount } from '../linkedFixtures';
import { TabBoard } from '../TabBoard';
import { tabWidgets } from '../tabs';
import { dashboardQueryKey, useDashboard } from '../useDashboard';
import { BoardHost } from './BoardHost';
import { createLookStore, type BoardLook, type LookStore } from './store';

function card(id: number, chart_type: Widget['chart_type']): Widget {
  const text = chart_type === 'text' || chart_type === 'heading';
  return {
    id, dashboard_id: 3, tab_id: null, title: `w${String(id)}`, chart_type, body: text ? String(id) : null,
    visual_config: { x: null, y: [], money: [] }, position: id, width: chart_type === 'heading' ? 24 : 12,
    height: 1, col: null, row: null, project_id: text ? null : 1,
  };
}

// Two boards with a heading between them, which arrange mode folds into one.
const CARDS = [card(1, 'kpi'), card(2, 'text'), card(3, 'heading'), card(4, 'table'), card(5, 'line')] as const;

function Board({ store, admin, ref }: { store: LookStore; admin: boolean; ref: Ref<QueryClient> }) {
  const client = useQueryClient();
  useImperativeHandle(ref, () => client, [client]);
  const { data } = useDashboard(3, false);
  if (!data) return null;
  const tab = data.tabs[0] ?? null;
  return (
    <BoardHost store={store} tabbed={tab !== null}>
      <TabBoard widgets={tabWidgets(orderWidgets(data.widgets), tab)} layout="seamed" filters={{}} onClearFilters={undefined}
        admin={admin} editable savable={() => false} databaseName={() => null} store={store} />
    </BoardHost>
  );
}

async function mountBoard(admin = true) {
  const store = createLookStore();
  const client = createRef<QueryClient>();
  const page = await mount('', { independent: true }, () => <Board store={store} admin={admin} ref={client} />);

  async function save(widgets: readonly Widget[], tabs: DashboardView['tabs'] = []) {
    await act(async () => {
      client.current?.setQueryData<DashboardView>(dashboardQueryKey(3), {
        id: 3, folder_id: 1, title: 'Board', description: '', filters: [], tabs,
        widgets: widgets.map((widget, position) => ({ ...widget, position })),
        can_build: true, lock: null, delete_lock: null, filters_locked: false,
      });
      await vi.advanceTimersByTimeAsync(5);
    });
  }

  // A changed key or parent remounts the card, replacing its actual node even if it looks identical.
  function cards() {
    const nodes = page.host.find(node => node.attributes.has('data-card') || node.attributes.get('aria-label') === t('text_card.label'));
    return new Map(nodes.map(node => {
      const id = Number(node.attributes.get('data-card') ?? node.textContent);
      const width = Number(node.attributes.get('class')?.match(/(?:^|\s)col-span-(\d+)/)?.[1]);
      return [id, { node, width }];
    }));
  }
  const alerts = () => page.host.find(node => node.attributes.get('href')?.startsWith('/settings/alerts/new?') === true);
  return { store, save, cards, requests: page.requests, alerts };
}

/** A look that moves every card and gives it another width and place in the reading order. */
function lookOf(width: number): BoardLook {
  return {
    stage: 'contents',
    before: null,
    grid: 'grid',
    after: null,
    settled: () => undefined,
    card: (id) => ({ width, height: 2, rank: 10 - id, overlay: null, frame: { className: 'x', style: { gridColumn: id }, 'data-arrange': id } }),
  };
}

describe('the cards through a visit to arrange mode', () => {
  it('stay where React keeps them, whatever the mode moves or sizes', async () => {
    const { store, save, cards, requests } = await mountBoard();
    await save(CARDS);
    const before = cards();
    expect([...before.keys()]).toEqual([1, 2, 4, 5]);
    expect(requests).toEqual([1, 4, 5].map(id => `POST /api/v1/widgets/${String(id)}/run`));
    for (const width of [6, 8, 12, 24]) {
      await act(() => store.set(lookOf(width)));
      const during = cards();
      expect([...during.keys()]).toEqual([2, 1, 5, 4]);
      for (const [id, { node }] of before) {
        expect(during.get(id)?.node).toBe(node);
        expect(during.get(id)?.width).toBe(width);
      }
    }
    await act(() => store.set(null));
    const restored = cards();
    expect([...restored.keys()]).toEqual([...before.keys()]);
    expect(restored).toEqual(before);
    for (const [id, { node }] of before) {
      expect(restored.get(id)?.node).toBe(node);
    }
    expect(requests).toHaveLength(3);
  });

  it('stay there when a save puts another card first', async () => {
    const { save, cards, requests } = await mountBoard();
    const [first, second, heading, fourth, fifth] = CARDS;
    await save(CARDS);
    const before = cards();
    expect([...before.keys()]).toEqual([1, 2, 4, 5]);
    await save([second, first, heading, fifth, fourth]);
    const after = cards();
    expect([...after.keys()]).toEqual([2, 1, 5, 4]);
    for (const [id, { node }] of before) {
      expect(after.get(id)?.node).toBe(node);
    }
    expect(requests).toHaveLength(3);
  });

  it.each([true, false])('keeps a card mounted when another tab blocks alerts during arrangement (admin %s)', async admin => {
    const { store, save, cards, alerts, requests } = await mountBoard(admin);
    const tabs = [{ id: 1, name: 'Open', position: 0 }, { id: 2, name: 'Other', position: 1 }];
    const visible = { ...card(1, 'kpi'), tab_id: 1, alerts: { count: 0, failed: 0, met: 0 } };
    const other = { ...card(2, 'kpi'), tab_id: 2 };
    await save([visible, other], tabs);
    const original = cards().get(1)?.node;
    expect(original).toBeDefined();
    expect(alerts()).toHaveLength(admin ? 1 : 0);

    await act(() => store.set(lookOf(8)));
    await save([visible, { ...other, shared_metric: true, project_id: null }], tabs);
    expect(alerts()).toHaveLength(0);
    expect(cards().get(1)?.node).toBe(original);
    expect(cards().get(1)?.width).toBe(8);
    await act(() => store.set(null));
    expect(alerts()).toHaveLength(0);
    expect(cards().get(1)?.node).toBe(original);
    expect(requests).toEqual(['POST /api/v1/widgets/1/run']);
  });
});
