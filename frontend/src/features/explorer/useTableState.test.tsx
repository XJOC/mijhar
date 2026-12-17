import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import { ME_QUERY_KEY } from '../auth/useMe';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { useTableState } from './useTableState';

function Probe() {
  const result = useTableState(new Set(['id']), 1);
  return <>{JSON.stringify(result?.jumpState ?? null)}</>;
}

function historyFor(field_scope: 'selected' | 'all') {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, { id: 1, role: 'viewer', access_revision: 'current' });
  client.setQueryData(WORKSPACE_TREE_KEY, { databases: [{ id: 1, is_active: true, field_scope }] });
  const entry = { pathname: '/data/1/items', search: '?page=2', state: { title: 'discard' } };
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <Probe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it('only carries the stamped path for a full project', () => {
  expect(historyFor('selected')).toBe('null');
  const full = historyFor('all');
  expect(full).toContain('/data/1/items?page=2');
  expect(full).toContain('current');
  expect(full).not.toContain('discard');
});
