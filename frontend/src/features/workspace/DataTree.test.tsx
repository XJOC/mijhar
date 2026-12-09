import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import type { WorkspaceProject } from '../../api/types';
import type { RoutePlace } from './currentProject';
import { DataTree } from './DataTree';

const NOWHERE: RoutePlace = { dashboardId: null, projectId: null, table: null, browseProjectId: null, folderId: null };
const databases: WorkspaceProject[] = [
  { id: 1, name: 'Shop', slug: 'shop', can_browse_tables: true, folders: [] },
  { id: 2, name: 'Stock', slug: 'stock', can_browse_tables: true, folders: [] },
];

function render(place: Partial<RoutePlace>) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <DataTree projects={databases} place={{ ...NOWHERE, ...place }} />
    </MemoryRouter>,
  );
}

it('lists each database as a link to its page, without tables', () => {
  const html = render({});
  expect(html).toContain('href="/data/1"');
  expect(html).toContain('href="/data/2"');
  expect(html).not.toContain('aria-current');
});

it('marks the database page as the current place', () => {
  expect(render({ projectId: 2 })).toMatch(/aria-current="page"[^>]*href="\/data\/2"/);
});

it('does not mark the database while one of its tables is open', () => {
  expect(render({ projectId: 1, table: 'orders' })).not.toMatch(/aria-current="page"[^>]*href="\/data\/1"/);
});
