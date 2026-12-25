import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, useState, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import type { DashboardView, FilterValues, QueryResult, Widget } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { BoardPlan } from '../editor/BoardPlan';
import { TileTools } from '../editor/TileTools';
import type { QueryWidget } from './cardKind';
import { DashboardContent } from './DashboardContent';
import { DrillContext } from './drillContext';
import { mount } from './linkedFixtures';
import { dashboardQueryKey } from './useDashboard';
import { widgetRunKey } from './useWidgetRun';
import { WidgetCard } from './WidgetCard';

const plain: QueryWidget = {
  id: 9, dashboard_id: 42, title: 'Amount', project_id: 3, chart_type: 'kpi', body: null,
  visual_config: { x: null, y: ['net_sales'], money: [], click: 'off' },
  tab_id: 1, width: 12, height: 2, col: null, row: null, position: 1, alerts: { count: 0, failed: 0, met: 0 },
};
const metric: QueryWidget = { ...plain, shared_metric: true, project_id: null };
const series: QueryWidget = {
  ...plain, visual_config: {
    x: 'day', y: ['cost'], money: [], click: 'off', kpi_mode: 'series',
    period: { from: 'start', to: 'end', time_zone: 'UTC', comparison: 'previous', coverage_start: '2024-01-01', coverage_end: '2024-02-29' },
  },
};
const pivot: QueryWidget = {
  ...plain, chart_type: 'pivot', visual_config: {
    x: 'region', col_col: 'channel', y: ['buyers'], money: [], click: 'off',
    pivot_levels: { children: ['city'], measures: [{ as: 'buyers', fn: 'distinct' }] },
  },
};
const amounts = (value: number): QueryResult => ({ columns: ['net_sales'], rows: [[String(value)]], truncated: false });
const board: DashboardView = {
  id: 42, folder_id: 2, title: 'Weekly', description: '', filters: [], widgets: [],
  tabs: [{ id: 1, name: 'One', position: 1 }, { id: 2, name: 'Two', position: 2 }],
  can_build: true, lock: null, delete_lock: null, filters_locked: false,
};

function render(widgets: Widget[], node?: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const dashboard = { ...board, widgets };
  client.setQueryData(ME_QUERY_KEY, { id: 7, role: 'admin', access_revision: 'A' });
  client.setQueryData(dashboardQueryKey(42), dashboard);
  client.setQueryData(widgetRunKey(9, {}), amounts(314159));
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/dashboards/42']}>{node ?? <DashboardContent dashboard={dashboard} />}</MemoryRouter>
    </QueryClientProvider>,
  );
  client.clear();
  return html;
}

test.each([metric, series])('private cards expose no cached amount, export, save as question, alert or share action %#', widget => {
  const html = render([widget]);
  expect(html).toContain(t('widget.refresh'));
  expect(html).toContain('aria-busy="true"');
  for (const forbidden of ['314,159', t('download.menu'), 'data-card-tool="csv"', 'data-card-tool="xlsx"', t('export.open'), t('board.share'), t('question.save_card'), '/settings/alerts/new']) {
    expect(html.includes(forbidden), forbidden).toBe(false);
  }
  expect(html.includes('/cards/9/edit')).toBe(widget === series);
});

test('a hidden tab blocks whole-board actions and alerts but leaves ordinary card downloads intact', () => {
  const html = render([plain, { ...metric, id: 10, tab_id: 2 }]);
  expect(html).not.toContain(t('export.open'));
  expect(html).not.toContain(t('board.share'));
  expect(html).not.toContain('/settings/alerts/new');
  for (const file of ['data-card-tool="csv"', 'data-card-tool="xlsx"']) expect(html).toContain(file);
  expect(html).toContain('314,159');
});

test.each([true, false])('empty selections keep downloads and show the bell only for independent filters (independent=%s)', async independent => {
  const page = await mount('', { independent }, dashboard => {
    const widgets = dashboard.widgets.map(widget => ({ ...widget, alerts: { count: 0, failed: 0, met: 0 } }));
    return <DashboardContent dashboard={{ ...dashboard, widgets }} />;
  });
  expect(page.requests).toContainEqual({ filters: { region: [], city: [] } });
  expect(page.button(t('export.open'))).toBeDefined();
  const card = page.card();
  expect(card?.find(node => node.attributes.get('data-card-tool') === 'csv')).toHaveLength(1);
  const bells = card?.find(node => node.attributes.get('aria-label') === t('alert.bell_new') || node.attributes.get('data-card-tool') === 'alert');
  expect(bells?.length).toBe(independent ? 1 : 0);
  expect(card?.find(node => node.attributes.get('href')?.startsWith('/settings/alerts/new') === true).length).toBe(independent ? 1 : 0);
});

test('a source pivot retains aggregate downloads and sharing, but no alert on a subtotal', () => {
  const html = render([pivot]);
  for (const control of [t('export.open'), t('board.share'), 'data-card-tool="csv"', 'data-card-tool="xlsx"']) {
    expect(html.includes(control), control).toBe(true);
  }
  expect(html).not.toContain('/settings/alerts/new');
  expect(render([plain])).toContain('/settings/alerts/new');
});

test('the edit page can remove a placement without opening or submitting it as SQL', () => {
  const noop = () => undefined;
  const html = render([metric], (
    <BoardPlan
      widgets={[metric]}
      foreign={() => false}
      tools={(widget) => <TileTools widget={widget} tabs={board.tabs} moving={false} onMoveToTab={noop} invalidate={[]} onDeleted={noop} />}
    />
  ));
  expect(html).toContain(t('cardSafety.metric'));
  expect(html).not.toMatch(/\/cards\/9\/edit|<select/);
  expect(html).toContain(t('widgets.delete_named').replace('{name}', metric.title));
});

async function settle() {
  await act(async () => { await vi.advanceTimersByTimeAsync(10); });
  await act(async () => { await vi.dynamicImportSettled(); });
}

function sample(widget: QueryWidget, filters: FilterValues) {
  return <WidgetCard widget={widget} filters={filters} actions={{}} layout="seamed" databaseName={null} />;
}

test('filters, definition and access each require a fresh run, even after a late reply or failed refresh', async () => {
  const replies: ((response: Response) => void)[] = [];
  const signals: AbortSignal[] = [];
  function ChangingCard() {
    const [branch, setBranch] = useState('east');
    return (
      <>
        <button onClick={() => setBranch(branch === 'east' ? 'west' : 'east')}>Swap</button>
        {sample(metric, { branch: [branch] })}
      </>
    );
  }
  const page = await mount('', { independent: true }, () => {
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
      expect(url).toBe('/api/v1/widgets/9/run');
      if (init.signal) signals.push(init.signal);
      return new Promise<Response>(resolve => replies.push(resolve));
    });
    return <ChangingCard />;
  });
  async function release(index: number, value: number | null) {
    replies[index]?.(value === null ? Response.json({ code: 'query_timeout' }, { status: 504 }) : Response.json(amounts(value)));
    await settle();
  }
  await release(0, 415);
  expect(page.shows(415)).toBe(true);
  await page.press('Swap');
  expect(page.shows(415)).toBe(false);
  await page.press('Swap');
  expect(page.shows(415)).toBe(false);
  expect(signals[1]?.aborted).toBe(true);
  await release(1, 416);
  expect(page.shows(416)).toBe(false);
  await release(2, 417);
  expect(page.shows(417)).toBe(true);
  await page.revise('definition');
  expect(page.shows(417)).toBe(false);
  await page.revise('access');
  expect(signals[3]?.aborted).toBe(true);
  await release(3, 418);
  expect(page.shows(418)).toBe(false);
  await release(4, 419);
  expect(page.shows(419)).toBe(true);
  await page.press(t('widget.refresh'));
  expect(page.shows(419)).toBe(false);
  await release(5, null);
  expect(page.shows(419)).toBe(false);
  expect(page.button(t('action.retry'))).toBeDefined();
  expect(replies).toHaveLength(6);
});

test('a successful retry focuses the calculation after the lazy comparison mounts', async () => {
  const applied = { start: ['2024-02-01'], end: ['2024-02-01'] };
  const result: QueryResult = {
    columns: ['day', 'cost'], rows: [['2024-02-01', 53], ['2024-01-31', 42]], truncated: false,
    period: {
      comparison: 'previous', timeZone: 'UTC', start: '2024-02-01', endExclusive: '2024-02-02',
      coverage: { start: '2024-01-01', endExclusive: '2024-03-01' }, executedAt: '2024-02-03T09:00Z',
    },
  };
  const page = await mount('', { independent: true }, () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(Response.json({ code: 'query_timeout' }, { status: 504 }))
      .mockResolvedValueOnce(Response.json(result))
      .mockResolvedValueOnce(Response.json({ code: 'forbidden' }, { status: 403 })));
    const date = { kind: 'date' as const, multiple: false, allowed_values: [] };
    const filters = [{ ...date, name: 'start', label: 'Start', range_to: 'end' }, { ...date, name: 'end', label: 'End' }];
    return <DrillContext value={{ applied, filters, pick: () => undefined }}>{sample(series, applied)}</DrillContext>;
  });
  const focus = vi.fn();
  const summary = () => page.host.find(node => node.tagName === 'SUMMARY')[0];
  const lookup = vi.spyOn(HTMLElement.prototype, 'querySelector').mockImplementation(selector => {
    const node = selector === 'summary' ? summary() : null;
    if (!node) return null;
    node.focus = focus;
    return node as unknown as HTMLElement;
  });
  try {
    await page.press(t('action.retry'));
    await settle();
    expect(summary()?.textContent).toBe(t('timeCard.details'));
    expect(focus).toHaveBeenCalledOnce();
    await page.revise('access');
    expect(page.card()?.textContent).toContain(t('widget.forbidden'));
    expect(page.card()?.textContent).not.toContain('53');
    expect(summary()).toBeUndefined();
    expect(page.button(t('widget.refresh'))).toBeUndefined();
  } finally {
    lookup.mockRestore();
  }
});

test('a successful retry focuses the heading of a multi-level table', async () => {
  const levels: QueryResult = {
    columns: ['__level', '__all', 'region', 'city', 'channel', 'buyers'],
    rows: [[0, 1, null, null, null, 4], [0, 0, null, null, 'web', 4], [1, 1, 'east', null, null, 4],
      [1, 0, 'east', null, 'web', 4], [2, 1, 'east', 'khobar', null, 4], [2, 0, 'east', 'khobar', 'web', 4]],
    truncated: false,
  };
  const page = await mount('', { independent: true }, () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(Response.json({ code: 'query_timeout' }, { status: 504 }))
      .mockResolvedValueOnce(Response.json(levels)));
    return sample(pivot, {});
  });
  const focused: string[] = [];
  const stub = HTMLElement.prototype as unknown as { focus: (this: { tagName: string }) => void };
  const focus = vi.spyOn(stub, 'focus').mockImplementation(function (this: { tagName: string }) {
    focused.push(this.tagName);
  });
  try {
    await page.press(t('action.retry'));
    await settle();
    expect(focused).toEqual(['H3']);
  } finally {
    focus.mockRestore();
  }
});
