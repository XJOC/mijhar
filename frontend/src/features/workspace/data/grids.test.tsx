import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, test } from 'vitest';

import type { Layout, WorkspaceTree } from '../../../api/types';
import { HomeRecent } from '../../browse/HomeRecent';
import { TileSkeletons } from '../../browse/MapParts';
import { SETTINGS_KEY } from '../../dashboards/useBoardLayout';
import { DatabasePage } from './DatabasePage';

const AT = '2026-12-09 10:00:00';
const tree: WorkspaceTree = {
  projects: [{ id: 1, name: 'Shop', path_only: false, folders: [], dashboards: [{ id: 9, title: 'Sales', card_count: 1, updated_at: AT, favorite: false, outline: [] }] }],
  databases: [{ id: 3, name: 'store', kind: 'mysql', is_active: true }],
};

const SCREENS: Record<string, ReactNode> = {
  home: (
    <HomeRecent
      tree={tree}
      recent={[
        { kind: 'dashboard', id: 9, title: 'Sales', folder_id: 1, viewed_at: AT },
        { kind: 'table', project_id: 3, table: 'orders', viewed_at: AT },
      ]}
    />
  ),
  folder: <TileSkeletons count={2} />,
  database: (
    <Routes>
      <Route path="/data/:id" element={<DatabasePage />} />
    </Routes>
  ),
};

function render(layout: Layout, screen: ReactNode): string {
  const client = new QueryClient();
  client.setQueryData(SETTINGS_KEY, { board_layout: layout });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/data/3']}>{screen}</MemoryRouter>
    </QueryClientProvider>,
  );
}

test.each(Object.keys(SCREENS))('the %s grid follows the organization\'s card shape', (name) => {
  const seamed = render('seamed', SCREENS[name]);
  expect(seamed).toContain('ps-px pt-px');
  expect(seamed).toContain('-ms-px -mt-px');
  expect(seamed).not.toContain('gap-3 grid-cols');

  const spaced = render('spaced', SCREENS[name]);
  expect(spaced).toContain('grid gap-3');
  expect(spaced).toContain('rounded-md');
  expect(spaced).not.toContain('-ms-px');
});

test('a recent tile links separately to its content and its current parent', () => {
  const html = render('spaced', SCREENS.home);
  for (const path of ['/dashboards/9', '/folders/1', '/data/3/orders', '/data/3']) {
    expect(html).toContain(`href="${path}"`);
  }
});
