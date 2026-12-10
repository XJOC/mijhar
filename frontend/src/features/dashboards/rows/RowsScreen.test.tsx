import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { ApiError } from '../../../api/client';
import type { DashboardView, Me, QueryResult, Widget } from '../../../api/types';
import { ME_QUERY_KEY } from '../../auth/useMe';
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

const admin: Me = { id: 1, email: 'a@example.com', name: '', role: 'admin' };

type Seed = { data: QueryResult } | { error: ApiError } | null;

function render(card: number, seed: Seed, path = rowsPath(3, { card, ...by }, filters, applied)): string {
  // A seeded failure is shown as it is; by default a mounted failed query would start again.
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
  client.setQueryData(ME_QUERY_KEY, admin);
  const key = ['widgets', card, 'rows', applied, by];
  if (seed !== null && 'data' in seed) {
    client.setQueryData(key, seed.data);
  } else if (seed !== null) {
    client.getQueryCache().build(client, { queryKey: key }).setState({ status: 'error', error: seed.error, fetchStatus: 'idle' });
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <RowsScreen dashboard={dashboard} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const result = (count: number, truncated: boolean): QueryResult => ({
  columns: ['id', 'city', 'amount'],
  rows: Array.from({ length: count }, (_, index) => [index + 1, 'الرياض', '40.50']),
  truncated,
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
