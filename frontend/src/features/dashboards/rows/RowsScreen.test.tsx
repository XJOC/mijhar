import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { ApiError } from '../../../api/client';
import { accessKey } from '../../../api/session';
import type { DashboardView, Me, QueryResult, RowsBy, Widget } from '../../../api/types';
import { t } from '../../../i18n';
import { ME_QUERY_KEY } from '../../auth/useMe';
import { readFilterValues } from '../filters';
import { rowsPath } from '../rowsLink';
import { RowsScreen } from './RowsScreen';

const filters = [{ name: 'city', label: 'المدينة', kind: 'text' as const, multiple: false, allowed_values: [] }];
const by = { column: 'city', value: 'الرياض' };
const applied = { city: [] };

function card(id: number, rows: boolean | undefined): Widget {
  return { id, dashboard_id: 3, tab_id: null, title: 'الطلبات حسب المدينة', chart_type: 'bar', body: null, visual_config: { x: 'city', y: ['n'], money: [] }, position: id, width: 2, height: 2, col: null, row: null, project_id: 1, rows };
}

const dashboard: DashboardView = {
  id: 3,
  folder_id: 1,
  title: 'مبيعات الشهر',
  description: '',
  filters,
  tabs: [],
  widgets: [card(5, true), card(6, false), card(7, undefined)],
  can_build: true,
  lock: null,
  delete_lock: null,
  filters_locked: false,
};

const admin: Me = { id: 1, email: 'a@example.com', name: '', role: 'admin', access_revision: 'r1' };

type Seed = { data: QueryResult } | { error: ApiError } | null;

function render(card: number, seed: Seed, path = rowsPath(3, { card, ...by }, filters, applied), state: unknown = null, view = dashboard, split?: RowsBy): string {
  const { pathname, search, searchParams } = new URL(path, 'https://example.test');
  // A seeded failure is shown as it is; by default a mounted failed query would start again.
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
  client.setQueryData(ME_QUERY_KEY, admin);
  const key = ['widgets', card, 'rows', readFilterValues(view.filters, searchParams), by, ...(split === undefined ? [] : [split])];
  if (seed !== null && 'data' in seed) {
    client.setQueryData(key, seed.data);
  } else if (seed !== null) {
    client.getQueryCache().build(client, { queryKey: key }).setState({ status: 'error', error: seed.error, fetchStatus: 'idle' });
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[{ pathname, search, state }]}>
        <RowsScreen dashboard={view} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const result = (count: number, truncated: boolean): QueryResult => ({
  columns: ['id', 'city', 'amount'],
  rows: Array.from({ length: count }, (_, index) => [index + 1, 'الرياض', '40.50']),
  truncated,
});

const filtered = rowsPath(3, { card: 5, ...by }, filters, { city: ['private-filter'] });
const jump = { access: accessKey(admin), figure: 'private-figure' };

function expectHidden(html: string) {
  expect(html).not.toContain(by.value);
  expect(html).not.toContain('private-');
  expect(html).not.toContain('الطلبات حسب المدينة');
  expect(html).not.toContain('شروط الصفوف');
  expect(html).not.toContain('<table');
  expect(html).not.toContain('CSV');
  expect(html).not.toContain('/dashboards/3?');
}

describe('rows access and history', () => {
  it.each(['region', 'card', 'col', 'value', 'split_col', 'split_value', 'missing'])('withholds warm rows on a linked address with parent %s', name => {
    const field = { name, kind: 'text' as const, multiple: false, allowed_values: [], values_query: { project_id: 3 } };
    const parent = { ...field, label: 'Region' };
    const city = { ...field, name: 'city', label: 'City', depends_on: name };
    const view = { ...dashboard, filters: name === 'missing' ? [city] : [parent, city] };
    for (const state of [null, jump]) {
      const html = render(5, { data: result(1, false) }, filtered + '&region=east', state, view);
      expectHidden(html);
      expect(html).toContain(name === 'region' ? 'aria-busy="true"' : 'href="/dashboards/3"');
    }
  });

  it.each([
    { ...admin, id: 2 },
    { ...admin, access_revision: 'r0' },
  ])('rejects a previous access key even with cached rows', (previous) => {
    const html = render(5, { data: result(1, false) }, filtered, { ...jump, access: accessKey(previous) });
    expectHidden(html);
    expect(html).toContain('href="/dashboards/3"');
    expect(html).toContain('الصفوف تحتاج صلاحية');
  });

  it('only shows the figure for a current jump and preserves verified direct filters', () => {
    const seed = { data: result(1, false) };
    expect(render(5, seed, filtered, jump)).toContain(jump.figure);
    const direct = render(5, seed, filtered);
    expect(direct).toContain('href="/dashboards/3?city=private-filter"');
    expect(direct).toContain('صف واحد');
    expect(direct).not.toContain(jump.figure);
  });

  it.each([403, 404, 504])('hides details and filtered links after a %i response', (status) => {
    const seed = { error: new ApiError(status, 'forbidden') };
    for (const state of [jump, null]) {
      const html = render(5, seed, filtered, state);
      expectHidden(html);
      expect(html).toContain('href="/dashboards/3"');
    }
  });

  it('withholds details while loading and for missing cards', () => {
    expectHidden(render(5, null, filtered, jump));
    expectHidden(render(6, null));
  });
});

describe('the rows page', () => {
  it('names the value in the headline, the card, and the clicked condition first', () => {
    const html = render(5, { data: result(3, false) });
    expect(html).toContain('الصفوف خلف «الرياض»');
    expect(html).toContain('من بطاقة «الطلبات حسب المدينة»');
    expect(html).toContain('شروط الصفوف');
    expect(html.indexOf('border-accent')).toBeGreaterThan(-1);
    expect(html).toContain('3 صفوف');
    expect(html).toContain('جُلبت');
  });

  it('shows the placeholder rows while the request is out', () => {
    const html = render(5, null);
    expect(html).toContain('جارٍ تحميل الصفوف');
    expect(html).toContain('aria-busy="true"');
  });

  it('says it holds the first rows at the limit', () => {
    const html = render(5, { data: result(1000, true) });
    expect(html).toContain('أول 1,000 صف');
    expect(html).toContain('CSV');
  });

  it('says there are no rows, and offers the way back with the dashboard filters', () => {
    const html = render(5, { data: result(0, false) });
    expect(html).toContain('لا صفوف خلف «الرياض» بهذه الفلاتر');
    expect(html).toContain('رجوع إلى اللوحة');
  });

  it('shows the permission sentence for 403 and the gone sentence for 404', () => {
    expect(render(5, { error: new ApiError(403, 'forbidden') })).toContain('الصفوف تحتاج صلاحية');
    expect(render(5, { error: new ApiError(404, 'not_found') })).toContain('لم تعد هذه البطاقة تعرض صفوفاً');
  });

  it('gives an admin the editor link and a retry on a failed read, with no machine code', () => {
    const html = render(5, { error: new ApiError(504, 'query_timeout') });
    expect(html).toContain('تعذّر تحميل الصفوف');
    expect(html).toContain('href="/cards/5/edit?dashboard=3"');
    expect(html).toContain('إعادة المحاولة');
    expect(html).not.toContain('query_timeout');
  });

  it('is gone for a card without rows, a missing card, and a link without a value', () => {
    expect(render(6, null)).toContain('لم تعد هذه البطاقة تعرض صفوفاً');
    expect(render(7, null)).toContain('لم تعد هذه البطاقة تعرض صفوفاً');
    expect(render(99, null)).toContain('لم تعد هذه البطاقة تعرض صفوفاً');
    expect(render(5, null, '/dashboards/3/rows?card=5&col=city')).toContain('هذا الرابط لا يشير إلى صفوف');
  });

  it('does not show a sort button or a search box: the order is the rows source', () => {
    const html = render(5, { data: result(3, false) });
    expect(html).not.toContain('aria-sort');
    expect(html).not.toContain('type="search"');
  });
});

describe('the row of actions and the cells of the rows page', () => {
  it('names its four actions, the way back first, in the quiet row of a board', () => {
    const html = render(5, { data: result(3, false) });
    const row = html.slice(html.indexOf('role="group"'), html.indexOf('شروط الصفوف'));
    const names = [t('rows.back'), t('dashboard.copy_link'), t('rows.refresh')].map((name) => row.indexOf(`aria-label="${name}"`));
    expect(Math.min(...names)).toBeGreaterThan(0);
    expect(names).toEqual([...names].sort((a, b) => a - b));
    expect(row).toContain(t('rows.short_back'));
    expect(row).toContain(t('rows.csv'));
    expect(row).not.toContain('border-seam-strong');
  });

  it('names both values of a split mark, asks for the rows of both, and mutes both columns', () => {
    const split = { column: 'pay', value: 'نقدي' };
    const data: QueryResult = { columns: ['id', 'city', 'pay'], rows: [[1, 'الرياض', 'نقدي']], truncated: false };
    const path = rowsPath(3, { card: 5, ...by, split }, filters, applied);
    const html = render(5, { data }, path, null, dashboard, split);
    expect(html).toContain('الصفوف خلف «الرياض، نقدي»');
    expect(html.match(/border-accent/g)).toHaveLength(2);
    expect(html).toContain('<span class="text-muted">نقدي</span>');
    // The rows of one value alone are another page's.
    expect(render(5, { data }, path)).toContain('aria-busy="true"');
  });

  it('writes a column of months as months, also in the muted column that was clicked', () => {
    const months: QueryResult = { columns: ['city', 'month'], rows: [['الرياض', '2026-11-01'], ['الرياض', '2026-12-01']], truncated: false };
    const html = render(5, { data: months });
    expect(html).toContain('>نوفمبر 2026<');
    expect(html).not.toContain('1 نوفمبر 2026');
  });
});
