import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../../api/client';
import { queryClient as appQueryClient } from '../../api/queryClient';
import type { DashboardView, Me, Tab, Widget, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { EditorHeader } from '../editor/EditorHeader';
import type { CardDraft } from '../editor/useCardDraft';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { CardEmpty, CardError, CardRenderFailed } from './CardStates';
import { BarList } from './charts/BarList';
import { toChartData } from './charts/chartData';
import { DashboardPage } from './DashboardPage';
import { DashboardScreen } from './DashboardScreen';
import { CardContext, DrillContext, useMarks } from './drillContext';
import { TabStrip } from './TabStrip';
import { dashboardQueryKey } from './useDashboard';
import * as strip from './useTabStrip';
import { useWidgetRun, widgetRunKey } from './useWidgetRun';

// The real hook still answers from the cache; the spy only records which cards asked to run.
vi.mock('./useWidgetRun', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./useWidgetRun')>();
  return { ...actual, useWidgetRun: vi.fn(actual.useWidgetRun) };
});

const runSpy = vi.mocked(useWidgetRun);

const OVERVIEW: Tab = { id: 11, name: 'نظرة عامة', position: 0 };
const CITIES: Tab = { id: 12, name: 'المدن', position: 1 };
const NOTES: Tab = { id: 13, name: 'ملاحظات', position: 2 };
const EMPTY: Tab = { id: 14, name: 'فارغ', position: 3 };

function card(id: number, tab: Tab | null, kind: Widget['chart_type'], body: string | null = null): Widget {
  const text = kind === 'text' || kind === 'heading';
  return {
    id,
    dashboard_id: 3,
    tab_id: tab?.id ?? null,
    title: text ? '' : `Card ${String(id)}`,
    chart_type: kind,
    sql_query: text ? '' : 'SELECT 1',
    body,
    visual_config: { x: null, y: kind === 'kpi' ? ['n'] : [], money: [] },
    position: id,
    width: kind === 'heading' ? 24 : 12,
    height: 1,
    col: null,
    row: null,
    project_id: 1,
  };
}

const THREE_TABS = [
  card(1, OVERVIEW, 'kpi'),
  card(2, OVERVIEW, 'table'),
  card(3, OVERVIEW, 'heading', 'آخر الطلبات'),
  card(4, OVERVIEW, 'text', 'ملاحظة **مهمة**'),
  card(5, OVERVIEW, 'kpi'),
  card(6, CITIES, 'bar'),
  card(7, CITIES, 'table'),
  card(8, NOTES, 'text', 'نص وحده'),
];

const admin: Me = { id: 1, email: 'a@example.com', name: '', role: 'admin' };
const viewer: Me = { id: 2, email: 'v@example.com', name: '', role: 'viewer' };

const tree: WorkspaceTree = {
  projects: [{ id: 2, name: 'Shop', path_only: false, dashboards: [], folders: [{ id: 1, name: 'Main', path_only: false, folders: [], dashboards: [{ id: 3, title: 'Sales', card_count: 2, updated_at: '2026-12-09 10:00:00', favorite: false, outline: [] }] }] }],
  databases: [{ id: 1, name: 'Shop', kind: 'mysql', is_active: true }],
};

interface Options {
  tabs?: Tab[];
  widgets?: Widget[];
  me?: Me;
  search?: string;
}

function render({ tabs = [OVERVIEW, CITIES, NOTES], widgets = THREE_TABS, me = admin, search = '' }: Options = {}): string {
  const client = new QueryClient();
  client.setQueryData(['dashboard-screen'], () => DashboardScreen);
  const view: DashboardView = { id: 3, folder_id: 1, title: 'Sales', description: '', filters: [], tabs, widgets, can_build: me.role === 'admin', lock: null, delete_lock: null, filters_locked: false };
  client.setQueryData(ME_QUERY_KEY, me);
  client.setQueryData(dashboardQueryKey(3), view);
  client.setQueryData(WORKSPACE_TREE_KEY, tree);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/dashboards/3${search}`]}>
        <Routes>
          <Route path="/dashboards/:id" element={<DashboardPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The ids of the cards that asked to run since the last reset, once each. */
function ranIds(): number[] {
  return [...new Set(runSpy.mock.calls.map(([id]) => id))].sort((a, b) => a - b);
}

beforeEach(() => {
  runSpy.mockClear();
});

// The base size must survive the phone breakpoint, including a 768px touch screen.
function expectTouchTarget(tag: string) {
  const classes = tag.match(/class="([^"]+)"/)?.[1]?.replaceAll('!', '').split(/\s+/);
  expect(classes).toEqual(expect.arrayContaining(['min-h-11', 'min-w-11']));
}

function CityBars() {
  const result = { columns: ['city', 'n'], rows: [['جدة', 900], ['أبها', 500]], truncated: false };
  const marks = useMarks(result, 'city');
  const chart = toChartData(result, { x: 'city', y: ['n'], money: [] }, 'bar');
  return chart.ok && <BarList result={result} data={chart.data} marks={marks} />;
}

describe('dashboard touch targets', () => {
  it('keeps short and unbroken tab names readable and focusable in the scrolling strip', () => {
    const tabs = [{ ...OVERVIEW, name: 'A' }, { ...CITIES, name: 'مدن'.repeat(20) }];
    const html = renderToStaticMarkup(<TabStrip tabs={tabs} openId={CITIES.id} onOpen={vi.fn()} />);
    const buttons = html.match(/<button[^>]*role="tab"[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(2);
    buttons.forEach(expectTouchTarget);
    expect(html).toContain('مدن'.repeat(20));
    expect(html).toContain('wrap-anywhere');
    expect(html).not.toMatch(/truncate|whitespace-nowrap/);
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
  });

  it('keeps the all-tabs trigger named and outside the scrolling list when names overflow', () => {
    const edges = vi.spyOn(strip, 'useStripEdges').mockReturnValueOnce({ over: true, start: true, end: true });
    try {
      const html = renderToStaticMarkup(<TabStrip tabs={[OVERVIEW, CITIES, NOTES]} openId={CITIES.id} onOpen={vi.fn()} />);
      const trigger = html.slice(html.indexOf('</div>'));
      expectTouchTarget(trigger.match(/<button[^>]*aria-expanded="false"[^>]*>/)?.[0] ?? '');
      expect(trigger).toContain(t('tabs.all'));
      expect(trigger).not.toContain('max-phone:hidden');
    } finally {
      edges.mockRestore();
    }
  });

  it('reserves the same space in each bar row after the destination is removed', () => {
    const link = { dashboard_id: 42, column: 'city', target: 'delivery_city', filters: [] };
    const filter = { name: 'city', label: 'المدينة', kind: 'text' as const, multiple: false, allowed_values: [] };
    function draw(linked: boolean) {
      const links = new Map(linked ? [[5, link]] : []);
      return renderToStaticMarkup(
        <DrillContext value={{ filters: [filter], applied: { city: ['جدة'] }, pick: vi.fn(), links }}>
          <CardContext value={{ id: 5, title: 'الطلبات', rows: false, off: false }}><CityBars /></CardContext>
        </DrillContext>,
      );
    }
    const local = draw(false);
    const rows = local.match(/<li[^>]*>/g) ?? [];
    expect(rows).toHaveLength(2);
    rows.forEach(expectTouchTarget);
    expect(rows).toEqual(draw(true).match(/<li[^>]*>/g));
    const marks = local.match(/<button[^>]*data-mark=[^>]*>/g) ?? [];
    expect(marks).toHaveLength(2);
    marks.forEach(expectTouchTarget);
    expect(local).not.toContain('aria-haspopup');
    expect(local).toContain('aria-current="true"');
  });
});

describe('actions with wrapping labels', () => {
  it('keeps retry, edit, clear and redraw available inside a narrow card', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <CardError kind="bar" error={new ApiError(504, 'query_timeout')} onRetry={vi.fn()} actions={{ editTo: '/cards/5/edit' }} />
        <CardEmpty kind="kpi" rows={1} actions={{ onClearFilters: vi.fn() }} />
        <CardRenderFailed kind="bar" onRetry={vi.fn()} />
      </MemoryRouter>,
    );
    const actions = html.match(/<(?:a|button)\b[^>]*>/g) ?? [];
    expect(actions).toHaveLength(4);
    actions.forEach(expectTouchTarget);
    expect(html.match(/whitespace-normal/g)).toHaveLength(4);
  });

  it('keeps the title, cancel and save controls alongside a warning or a failed save', () => {
    const draft = {
      form: { title: 'Sales' }, name: 'Sales', dirty: true, setForm: vi.fn(),
      status: { note: 'editor.note_failed', noteWarn: true, primary: 'save', saveDisabled: false },
      save: { pending: false, error: new ApiError(504, 'query_timeout') },
      builder: { def: null, active: false, name: '' },
    } as unknown as CardDraft;
    const html = renderToStaticMarkup(<MemoryRouter><EditorHeader draft={draft} cancelTo="/dashboards/3" crumbs={[]} /></MemoryRouter>);
    const [title = '', ...actions] = html.match(/<(?:input|a|button)\b[^>]*>/g) ?? [];
    expect(actions).toHaveLength(2);
    actions.forEach(expectTouchTarget);
    // The name is written large, so its field is taller than the target it has to be.
    expect(title).toMatch(/class="[^"]*\bmin-h-12 min-w-11 /);
    expect(html).toContain(t('editor.note_failed'));
    expect(html).toContain(t('errors.query_timeout'));
    expect(html).toContain(t('widgets.save'));
  });
});

describe('which cards run', () => {
  it('runs the first tab only when a three-tab dashboard opens, and no text or heading card', () => {
    render();
    expect(ranIds()).toEqual([1, 2, 5]);
  });

  it('runs the tab the address names, and nothing of the others', () => {
    render({ search: '?tab=12' });
    expect(ranIds()).toEqual([6, 7]);
  });

  it('runs nothing on a tab of text', () => {
    render({ search: '?tab=13' });
    expect(ranIds()).toEqual([]);
  });

  it('runs every query card of a dashboard without tabs, and still no text or heading card', () => {
    const widgets = [card(1, null, 'kpi'), card(2, null, 'heading', 'قسم'), card(3, null, 'text', 'نص'), card(4, null, 'table')];
    render({ tabs: [], widgets });
    expect(ranIds()).toEqual([1, 4]);
  });
});

describe('a tab already opened', () => {
  it('keeps its results in the cache, so returning to it sends no new request', async () => {
    const client = new QueryClient({ defaultOptions: appQueryClient.getDefaultOptions() });
    const fetches = vi.fn(() => Promise.resolve({ columns: ['n'], rows: [[1]], truncated: false }));
    const observe = () => new QueryObserver(client, { queryKey: widgetRunKey(1, {}), queryFn: fetches });
    // Opening the tab mounts its cards, leaving it unmounts them, returning mounts them again.
    const opened = observe();
    const stop = opened.subscribe(() => undefined);
    await opened.refetch();
    stop();
    const stopAgain = observe().subscribe(() => undefined);
    stopAgain();
    expect(fetches).toHaveBeenCalledTimes(1);
  });
});

describe('the strip', () => {
  it('is a tablist with every tab, the open one selected, and a panel the open tab labels', () => {
    const html = render({ search: '?tab=12' });
    expect(html).toContain('role="tablist"');
    expect(html.match(/role="tab"/g)).toHaveLength(3);
    expect(html).toMatch(/id="dashboard-tab-12"[^>]*aria-selected="true"|aria-selected="true"[^>]*id="dashboard-tab-12"/);
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(html).toContain('role="tabpanel"');
    expect(html).toContain('aria-labelledby="dashboard-tab-12"');
  });

  it('opens the first tab with a notice when the address names a tab that is gone', () => {
    const html = render({ search: '?tab=99' });
    expect(html).toContain(t('tabs.missing_notice'));
    expect(html).toMatch(/id="dashboard-tab-11"[^>]*aria-selected="true"|aria-selected="true"[^>]*id="dashboard-tab-11"/);
    expect(render({ search: '?tab=12' })).not.toContain(t('tabs.missing_notice'));
  });

  it('is not drawn for a dashboard without tabs, which looks as before', () => {
    const html = render({ tabs: [], widgets: [card(1, null, 'kpi')] });
    expect(html).not.toContain('role="tablist"');
    expect(html).not.toContain('role="tabpanel"');
    expect(html).not.toContain(t('tabs.refresh'));
  });

  it('names the refresh button for the open tab', () => {
    expect(render()).toContain(`aria-label="${t('tabs.refresh')}"`);
  });

  it('hides the refresh button on a tab of text, where nothing runs', () => {
    expect(render({ search: '?tab=13' })).not.toContain(t('tabs.refresh'));
  });
});

describe('text and heading cards', () => {
  it('draws the heading between two boards, outside both', () => {
    const html = render();
    const heading = html.indexOf('آخر الطلبات');
    expect(heading).toBeGreaterThan(-1);
    expect(html.slice(0, heading).match(/<div class="grid grid-cols-24/g)).toHaveLength(1);
    expect(html.slice(heading).match(/<div class="grid grid-cols-24/g)).toHaveLength(1);
    expect(html).toMatch(/<h2[^>]*>آخر الطلبات<\/h2>/);
  });

  it('draws the text with its marks, and gives an admin a way to edit it', () => {
    const html = render();
    expect(html).toContain('<strong class="font-semibold text-ink">مهمة</strong>');
    expect(html).toContain('href="/cards/4/edit?dashboard=3"');
    expect(html).toContain(t('text_card.edit'));
    expect(render({ me: viewer })).not.toContain('/cards/4/edit');
  });

  it('shows the viewer no query tools on a text card', () => {
    const html = render({ search: '?tab=13', me: viewer });
    expect(html).toContain('نص وحده');
    expect(html).not.toContain(t('widget.refresh'));
    expect(html).not.toContain(t('download.menu'));
  });
});

describe('an empty tab', () => {
  const widgets = [card(1, OVERVIEW, 'kpi'), card(2, CITIES, 'kpi')];

  it('says so, and gives an admin the way to add to it', () => {
    const html = render({ tabs: [OVERVIEW, CITIES, EMPTY], widgets, search: '?tab=14' });
    expect(html).toContain(t('tabs.empty_title'));
    expect(html).toContain('href="/dashboards/3/edit?tab=14"');
    expect(html).toContain('إضافة إلى «فارغ»');
    expect(html).not.toContain(t('tabs.refresh'));
  });

  it('gives a viewer the sentence and no link', () => {
    const html = render({ tabs: [OVERVIEW, CITIES, EMPTY], widgets, search: '?tab=14', me: viewer });
    expect(html).toContain(t('tabs.empty_title'));
    expect(html).not.toContain('/dashboards/3/edit');
  });
});
