import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';

import type { WorkspaceDatabase } from '../../api/types';
import { t } from '../../i18n';
import type { RoutePlace } from './currentProject';
import { DataTree } from './DataTree';

const NOWHERE: RoutePlace = { dashboardId: null, projectId: null, table: null, folderId: null };
const databases: WorkspaceDatabase[] = [
  { id: 1, name: 'Shop', kind: 'mysql', is_active: true },
  { id: 2, name: 'Stock', kind: 'postgres', is_active: false },
];

function render(place: Partial<RoutePlace>) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <DataTree databases={databases} place={{ ...NOWHERE, ...place }} />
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

it('says which database is off, as only an admin sees one', () => {
  const html = render({});
  expect(html.match(new RegExp(t('data.inactive'), 'g'))).toHaveLength(1);
});
