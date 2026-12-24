import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import type { ChartType, DashboardFilter, QueryResult, VisualConfig, Widget, WorkspaceDashboard, WorkspaceTree } from '../../api/types';
import { t } from '../../i18n';
import { boardLinkValues } from '../dashboards/boardLink';
import { peekQueryKey } from '../dashboards/useDashboard';
import { SubjectContext, type Subject } from '../questions/words';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { chooseDestination, filterChoices, linkMark, mapApplied, markColumn } from './boardLinkDraft';
import { CardEditor } from './CardEditor';
import { ClickGroup } from './ClickGroup';
import { withClick } from './rowsSource';
import type { CardAccess } from './useBuilderCard';
import { emptyWidget, toNewWidget } from './widgetInput';

const city: DashboardFilter = { name: 'city', label: 'المدينة', kind: 'text', multiple: false, allowed_values: [] };
const visual: VisualConfig = { x: 'city', y: ['n'], money: [] };

function render(extra: Partial<VisualConfig>, hasRows: boolean, filters: DashboardFilter[] = [city], type: 'bar' | 'kpi' = 'bar', access: CardAccess = 'admin') {
  return renderToStaticMarkup(
    <ClickGroup access={access} type={type} visual={{ ...visual, ...extra }} onVisual={() => undefined} result={null} filters={filters} hasRows={hasRows} />,
  );
}

describe('the click settings of a card', () => {
  it.each(['admin', 'uses'] as const)('lets %s change the switch and shows the filter a click sets', (access) => {
    const html = render({}, false, [city], 'bar', access);
    expect(html).toContain('السماح بالنقر على هذه البطاقة');
    expect(html).toContain('checked=""');
    expect(html).not.toContain('disabled=""');
    expect(html).toContain(t('editor.click_hint'));
    expect(html).toContain('النقر على «city» يفلتر «المدينة»');
    expect(html).not.toContain('يفتح الصفوف');
  });

  it('tells the admin to name the filter when none has the column name', () => {
    expect(render({}, false, [])).toContain('لا فلتر باسم «city»');
  });

  it('describes saved rows without instructions to change clicking or name a filter for looks', () => {
    const html = render({}, true, [], 'bar', 'looks');
    expect(html).toContain(t('editor.click_rows'));
    expect(html).toContain(t('build.other_database'));
    expect(html).not.toContain(t('editor.click_hint'));
    expect(html).not.toContain('لا فلتر باسم «city»');
  });

  it('says a click opens the rows when the card has a rows query', () => {
    expect(render({}, true)).toContain('والنقر يفتح الصفوف');
  });

  it('says nothing about the connection once the switch is off', () => {
    const html = render({ click: 'off' }, true);
    expect(html).not.toContain('checked=""');
    expect(html).not.toContain('يفلتر «المدينة»');
    expect(html).not.toContain('يفتح الصفوف');
  });

  it('is not there for a type with no marks', () => {
    expect(render({}, false, [city], 'kpi')).toBe('');
  });
});

function board(id: number, title: string): WorkspaceDashboard {
  return { id, title, card_count: 1, updated_at: '', outline: [], favorite: false };
}

const tree: WorkspaceTree = {
  databases: [],
  projects: [
    {
      id: 1, name: 'Shop', path_only: true, dashboards: [],
      folders: [
        { id: 2, name: 'Sales', path_only: false, can_build: true, dashboards: [board(41, 'Orders')], folders: [] },
        { id: 3, name: 'Logistics', path_only: false, can_build: false, dashboards: [board(42, 'Shipping')], folders: [] },
        { id: 4, name: 'Private', path_only: true, dashboards: [board(43, 'Hidden')], folders: [] },
      ],
    },
    { id: 5, name: 'Other', path_only: false, dashboards: [board(44, 'External')], folders: [] },
  ],
};

const month = { ...city, name: 'order_month', label: 'شهر الطلب', allowed_values: ['2026-11', '2026-10'] };
const channel = { ...city, name: 'channel', label: 'القناة', allowed_values: ['web'] };
const delivery = { ...city, name: 'delivery_city', label: 'مدينة التسليم' };
const purchase = { ...month, name: 'purchase_month', label: 'شهر الشراء' };
const shipping = { id: 42, folder_id: 3, title: 'Shipping', filters: [delivery, purchase] };
const link = { dashboard_id: 42, column: 'city', target: delivery.name, filters: [{ source: month.name, target: purchase.name }] };
const editPath = '/cards/73/edit?dashboard=41';
const sourceOnly: WorkspaceTree = {
  databases: [],
  projects: [{ id: 1, name: 'Shop', path_only: false, can_build: true, dashboards: [board(41, 'Orders')], folders: [] }],
};

interface EditorSetup {
  config?: VisualConfig;
  type?: ChartType;
  result?: QueryResult;
  subject?: Subject;
  destination?: typeof shipping | null;
  workspace?: WorkspaceTree | null;
  failed?: 'workspace' | 'destination';
}

function editor(path: string, access: CardAccess, setup: EditorSetup = {}) {
  const { config = visual, subject = 'card', type = 'bar', result = null, destination = shipping, workspace = tree } = setup;
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 240_000 } } });
  if (workspace) client.setQueryData(WORKSPACE_TREE_KEY, workspace);
  const key = [...peekQueryKey(shipping.id), 'link-draft'];
  if (destination) client.setQueryData(key, destination);
  if (setup.failed) {
    const queryKey = setup.failed === 'workspace' ? WORKSPACE_TREE_KEY : key;
    client.getQueryCache().find({ queryKey })?.setState({ status: 'error', error: new Error('private details') });
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <SubjectContext value={subject}>
          <ClickGroup access={access} type={type} visual={config} onVisual={() => undefined} result={result} filters={[month, channel]} hasRows={false} />
        </SubjectContext>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('internal dashboard destinations', () => {
  it.each(['/dashboards/41/cards/new', '/cards/73/edit?dashboard=41'])('offers readable siblings only on %s', (path) => {
    const html = editor(path, 'uses');
    expect(html).toContain('الوجهة داخل المشروع');
    expect(html).toContain('بلا انتقال');
    expect(html).toContain('Shipping');
    expect(html).not.toMatch(/Orders|Private|Hidden|External|type="url"/);
  });

  it('never offers a link on a question, public page, unrelated route or with looks alone', () => {
    const saved = { ...visual, board_link: link };
    for (const html of [
      editor(editPath, 'uses', { subject: 'question', config: saved }),
      editor('/p/example?dashboard=41', 'admin', { config: saved }),
      editor('/cards/73/edit', 'uses', { config: saved }),
      editor(editPath, 'looks', { config: saved }),
      editor(editPath, 'uses', { config: saved, workspace: { ...sourceOnly, projects: sourceOnly.projects.map((p) => ({ ...p, can_build: false })) } }),
      editor(editPath, 'admin', { config: withClick(saved, false) }),
    ]) {
      expect(html).not.toMatch(/الوجهة داخل المشروع|Shipping|مدينة التسليم/);
    }
  });

  it('opens a saved link without a matching local filter and explains omitted values', () => {
    const html = editor(editPath, 'admin', { config: { ...visual, board_link: link } });
    expect(html).toContain('value="42" selected="">Shipping');
    expect(html).toContain('value="delivery_city" selected="">مدينة التسليم');
    expect(html).toContain('شهر الطلب');
    expect(html).toContain('value="purchase_month" selected="">شهر الشراء');
    expect(html).toContain('عدم التمرير');
    expect(html).toContain('القناة');
    expect(html).toContain('الافتراضية');
    expect(html).toContain('لا يمنح الربط');
    expect(html).not.toContain('سمِّ الفلتر');
  });

  it.each(['متابعة الشحن للطلبات الواردة من المتجر الإلكتروني', 'ShipmentTrackingForOrdersPlacedInTheOnlineStore'])(
    'labels the mapping fields with the full verified title outside the select: %s', (title) => {
      const destination = { ...shipping, title };
      for (const config of [chooseDestination(visual, shipping.id), { ...visual, board_link: link }]) {
        const html = editor(editPath, 'uses', { config, destination });
        const fields = html.split('</select>')[1];
        expect(fields).toMatch(/<legend[^>]*wrap-anywhere/);
        expect(fields).toContain(`<bdi>${title}</bdi></legend>`);
        expect(fields).toContain('فلتر الوجهة');
        expect(html).not.toContain(shipping.title);
      }
      expect(editor(editPath, 'uses', { destination })).not.toContain(title);
    },
  );
});

it('lets preview filters wrap by content on phones even before choosing a destination', () => {
  const dashboard = {
    id: 41, folder_id: 2, title: 'Orders', description: '', tabs: [], widgets: [],
    filters: [month, channel, { ...city, allowed_values: ['جدة', 'الرياض'] }],
    can_build: true, lock: null, delete_lock: null, filters_locked: false,
  };
  // A value is tried only for a filter the query names.
  const sql_query = [month, channel, city].map((filter) => `SELECT {{${filter.name}}}`).join(' UNION ');
  const named: Widget = {
    id: 9, dashboard_id: 41, tab_id: null, title: 'Orders', chart_type: 'table', body: null, sql_query, visual_config: { x: null, y: [], money: [] },
    position: 0, width: 2, height: 2, col: null, row: null, project_id: 1,
  };
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/cards/9/edit?dashboard=41']}>
        <CardEditor dashboard={dashboard} widget={named} access="admin"
          databaseId={1} databases={[{ id: 1, name: 'Orders', kind: 'sqlite', is_active: true }]}
          entry={{ builder: false, table: null, needsDashboard: false }} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const preview = html.split(t('editor.filter_values'))[1]?.split('</section>')[0];
  expect(preview?.match(/<select /g)).toHaveLength(3);
  expect(preview).toContain('max-phone:[&amp;&gt;label]:basis-auto');
});

describe('destination checks', () => {
  const config = { ...visual, board_link: link };

  it('explains missing boards or fields and waits for the selected board before showing names', () => {
    expect(editor(editPath, 'uses', { workspace: null })).toContain('aria-busy="true"');
    expect(editor(editPath, 'uses', { workspace: sourceOnly })).toContain('لا توجد لوحة أخرى');
    const loading = editor(editPath, 'uses', { config, destination: null });
    expect(loading).toContain('aria-busy="true"');
    expect(loading).not.toMatch(/Shipping|مدينة التسليم/);
    expect(editor(editPath, 'uses', { config, destination: { ...shipping, filters: [] } })).toContain('لا توجد فلاتر');
  });

  it('offers a retry instead of leaking any cached names when the project tree fails', () => {
    const html = editor(editPath, 'uses', { config, failed: 'workspace' });
    expect(html).toContain('تعذّر تحميل لوحات المشروع');
    expect(html).toContain(t('action.retry'));
    expect(html).not.toMatch(/Shipping|مدينة التسليم|private details/);
  });

  it('redacts failed, moved and inaccessible targets without trusting a cached peek', () => {
    for (const html of [
      editor(editPath, 'uses', { config, failed: 'destination' }),
      editor(editPath, 'uses', { config, destination: { ...shipping, folder_id: 5 } }),
      editor(editPath, 'uses', { config, workspace: sourceOnly }),
    ]) {
      expect(html).toContain('الوجهة غير متاحة');
      expect(html).toContain(t('action.retry'));
      expect(html).toContain('بلا انتقال');
      expect(html).not.toMatch(/Shipping|مدينة التسليم|purchase_month|private details/);
    }
  });

  it('requires renewed confirmation after an axis or a filter changes', () => {
    const stale = editor(editPath, 'admin', { config: { ...config, x: 'region' } });
    expect(stale).toContain('راجع الربط');
    expect(stale).not.toContain('value="delivery_city" selected');
    const lost = editor(editPath, 'admin', { config, destination: { ...shipping, filters: [delivery] } });
    expect(lost).toContain('راجع الربط');
    expect(lost).toContain('إزالة الروابط الاختيارية');
  });

  it('never offers reserved filter names or a mark that overlaps a measure', () => {
    const destination = { ...shipping, filters: [delivery, { ...purchase, name: 'tab' }, { ...purchase, name: 'card' }] };
    const draft = chooseDestination(visual, 42);
    const html = editor(editPath, 'uses', { config: draft, destination });
    expect(html).toContain('مدينة التسليم');
    expect(html).not.toContain('شهر الشراء');
    expect(linkMark(draft, 'n', delivery.name)).toBe(draft);
    expect(linkMark(draft, 'city', 'card')).toBe(draft);
    expect(mapApplied(config, 'tab', 'new')).toBe(config);
    expect(mapApplied(config, 'status', 'tab')).toBe(config);
  });

  it('shows the automatic raw category and offers only visible, unique table columns', () => {
    const result = { columns: ['city', 'n', 'private'], rows: [['جدة', 900, 'hidden']], truncated: false };
    const draft = chooseDestination({ ...visual, x: null, table_columns: [{ name: 'private', hidden: true }] }, 42);
    const chart = editor(editPath, 'admin', { result, config: draft });
    expect(chart).toContain('يثبّت عمود الفئة «city»');
    expect(chart).not.toContain('900');
    const table = editor(editPath, 'admin', { type: 'table', result, config: draft });
    expect(table).toContain('value="city"');
    expect(table).not.toContain('value="n"');
    expect(table).not.toContain('private');
  });
});

describe('the settings sent with the card', () => {
  it('round-trips through the card payload and sends only explicit values to the destination', () => {
    const marked = linkMark(chooseDestination(visual, 42), 'city', delivery.name);
    const applied = { order_month: ['2026-11'], channel: ['web'] };
    const mark = { column: 'city', value: 'جدة' };
    function values(config: VisualConfig) {
      const form = { ...emptyWidget(1), chart_type: 'bar' as const, title: 'Orders', sql_query: "SELECT 'جدة' AS city, 900 AS n", visual_config: config };
      const saved = toNewWidget(41, form, [], null).visual_config.board_link;
      return saved && boardLinkValues(saved, mark, applied, [month, channel], shipping.filters);
    }
    expect(values(marked)).toEqual({ delivery_city: ['جدة'] });
    expect(values(mapApplied(marked, month.name, purchase.name))).toEqual({ delivery_city: ['جدة'], purchase_month: ['2026-11'] });
    expect(values(chooseDestination(marked, null))).toBeUndefined();
  });

  it('fixes the automatic category only on confirmation and never copies preview values', () => {
    const automatic = { ...visual, x: null };
    const draft = chooseDestination(automatic, 42);
    expect(draft.x).toBeNull();
    const marked = linkMark(draft, 'city', delivery.name);
    expect(marked).toEqual({ ...visual, board_link: { ...link, filters: [] } });
    expect(mapApplied(marked, month.name, purchase.name)).toEqual({ ...visual, board_link: link });
    expect(automatic).toEqual({ ...visual, x: null });
  });

  it('removes only the requested pair or link, and keeps the mapping when clicks are paused', () => {
    const saved = { ...visual, board_link: link };
    expect(mapApplied(saved, month.name, '')).toEqual({ ...visual, board_link: { ...link, filters: [] } });
    expect(chooseDestination(saved, null)).toEqual(visual);
    expect(chooseDestination(saved, 45).board_link?.filters).toEqual([]);
    expect(withClick(withClick(saved, false), true)).toEqual(saved);
    expect(saved.board_link.filters).toEqual([{ source: month.name, target: purchase.name }]);
  });

  it('does not replace an existing destination with an invalid identifier', () => {
    const saved = { ...visual, board_link: link };
    for (const id of [0, -1, 42.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) expect(chooseDestination(saved, id)).toBe(saved);
  });

  it('refuses duplicate targets, incompatible fields and partial lists', () => {
    const saved = { ...visual, board_link: link };
    expect(linkMark(saved, 'city', purchase.name)).toBe(saved);
    expect(mapApplied(saved, channel.name, delivery.name)).toBe(saved);
    expect(mapApplied(saved, channel.name, purchase.name)).toBe(saved);
    for (const to of [{ ...purchase, kind: 'date' as const }, { ...purchase, multiple: true }, { ...purchase, allowed_values: ['2026-11'] }]) {
      expect(filterChoices(link, [month], [delivery, to]).invalid).toBe(true);
    }
    const full = Array.from({ length: 24 }, (_, i) => ({ source: 's' + String(i), target: 't' + String(i) }));
    const capped = { ...visual, board_link: { ...link, filters: full } };
    expect(mapApplied(capped, month.name, purchase.name)).toBe(capped);
  });

  it('rejects ambiguous, obsolete and malformed mark columns', () => {
    const result = { columns: ['region', 'city', 'city'], rows: [], truncated: false };
    expect(markColumn('region', result)).toBe('region');
    expect(markColumn('city', result)).toBeNull();
    expect(markColumn('missing', result)).toBeNull();
    for (const name of [' city', '', 'x\n', 'z'.repeat(65)]) expect(markColumn(name, null)).toBeNull();
  });
});
