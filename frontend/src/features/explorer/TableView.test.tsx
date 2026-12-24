import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import type { Me, SchemaTable, WorkspaceDatabase } from '../../api/types';
import { t } from '../../i18n';
import { ME_QUERY_KEY } from '../auth/useMe';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { TableView } from './TableView';
import { pushTrail } from './trail';

const table: SchemaTable = {
  name: 'orders', approx_rows: null,
  columns: [{ name: 'id', primary_key: true, type: 'int' }],
  relations: [{ column: 'id', ref_column: 'id', ref_table: 'items' }],
};
const database: WorkspaceDatabase = { id: 1, name: 'Shop', kind: 'mysql', is_active: true };
const jump = pushTrail([], '/data/1/items?page=2', { revision: 'current', projectId: 1 });

function render(state: unknown, databases: WorkspaceDatabase[], revision = 'current', client = new QueryClient()) {
  client.setQueryData(ME_QUERY_KEY, {
    id: 1, role: 'viewer', name: '', email: '', access_revision: revision,
  } satisfies Me);
  client.setQueryData(WORKSPACE_TREE_KEY, { databases, projects: [] });
  const entry = { pathname: '/data/1/orders', search: '?filter_col=id&filter_val=privateValue', state };
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <TableView projectId={1} table={table} labels={new Map()} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const rows = client.getQueryCache().findAll({ queryKey: ['projects', 1, 'tables', 'orders', 'rows'] });
  return { html, queries: rows.map((query) => query.queryKey.at(-1)) };
}

describe('TableView history', () => {
  it('drops invalid jumps before mounting the badge or rows query', () => {
    for (const result of [
      render({ ...jump, title: 'old title' }, [database], 'different'),
      render({ projectId: 1, revision: 'current', title: 'old title' }, [database]),
      render(jump, [database], ''),
      render({ explorerTrail: jump.explorerTrail }, [database]),
      render(jump, [{ ...database, id: 2 }]),
      render(jump, [{ ...database, field_scope: 'selected' }, { ...database, id: 2 }]),
    ]) {
      expect(result.html).not.toContain('old title');
      expect(result.html).not.toContain('privateValue');
      expect(result.html).not.toContain(t('explorer.back'));
      expect(result.queries).toEqual([]);
    }
  });

  it('keeps current jumps and direct equality links distinct', () => {
    for (const source of [database, { ...database, field_scope: 'all' as const }]) {
      const current = render(jump, [source]);
      expect(current.html).toContain(t('explorer.back'));
      expect(current.html).toContain('privateValue');
      expect(current.queries).toEqual(['page=1&per_page=50&filter_col=id&filter_val=privateValue']);
    }
    const direct = render(null, [{ ...database, field_scope: 'selected' }]);
    expect(direct.html).not.toContain(t('explorer.back'));
    expect(direct.html).toContain('privateValue');
    expect(direct.queries).toHaveLength(1);
  });
});

describe('TableView controls', () => {
  it('keeps export and retry together before search when rows fail', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
    await client.prefetchQuery({
      queryKey: ['projects', 1, 'tables', 'orders', 'rows', 'page=1&per_page=50&filter_col=id&filter_val=privateValue'],
      queryFn: () => Promise.reject(new Error('offline')),
      retry: false,
    });
    const { html } = render(null, [database], 'current', client);
    const download = html.indexOf(t('explorer.export_csv'));
    const retry = html.indexOf(t('action.retry'));
    expect(download).toBeGreaterThan(-1);
    expect(retry).toBeGreaterThan(download);
    expect(html.indexOf('role="search"')).toBeGreaterThan(retry);
    expect(html.slice(html.lastIndexOf('<button', download), download)).toContain('max-phone:min-h-12');
  });
});
