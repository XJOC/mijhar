import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router';
import { expect, test, vi } from 'vitest';

import { t } from '../../../i18n';
import { indexFolders } from './folderIndex';
import { NO_GRANTS, type Grants } from './grants';
import { RoleEditor } from './RoleEditor';
import { SideColumn } from './SideColumn';
import type { RoleDatabaseView } from './useRoleData';

const source: RoleDatabaseView = { id: 7, name: 'Orders', kind: 'mysql', is_active: true };
const adminView: RoleDatabaseView = { ...source, field_scope: 'all', builder_only: false };

function grant(scope: 'all' | 'selected', builderOnly: boolean): Grants {
  return { ...NO_GRANTS, databases: new Set([7]), scopes: new Map([[7, scope]]), builderOnly: new Set(builderOnly ? [7] : []) };
}

function show(database: RoleDatabaseView, grants: Grants) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <SideColumn holders={[]} databases={[database]} grants={grants} blind={false} onChange={vi.fn()} />
    </MemoryRouter>,
  );
}

test('the role sees selected fields for browsing even when the administrator has SQL', () => {
  const html = show(adminView, grant('selected', true));
  expect(html).toContain(t('fieldRow.selected'));
  expect(html).not.toContain(t('fieldRow.sql'));
  expect(html).not.toContain('<button');
  expect(html).toContain('href="/settings/databases/7/fields"');
});

test('all fields retains the role’s own authoring level', () => {
  expect(show(adminView, grant('all', true))).toContain(t('fieldRow.builder'));
  expect(show({ ...adminView, builder_only: true }, grant('all', false))).toContain(t('fieldRow.sql'));
});

test('a new role cannot gain a protected or unavailable source in the editor', () => {
  for (const database of [adminView, { ...source, field_suspended: true }]) {
    const html = show(database, NO_GRANTS);
    expect(html).toContain(t('fieldRow.none'));
    expect(html).toContain('0/1');
    expect(html).not.toContain('<button');
    expect(html).toContain('href="/settings/databases/7/fields"');
  }
});

test('an unavailable source keeps its saved grant visible and locked', () => {
  const html = show({ ...source, field_suspended: true }, grant('all', true));
  expect(html).toContain(t('fieldRow.unavailable'));
  expect(html).toContain(t('fieldRow.builder'));
  expect(html).toContain('1/1');
  expect(html).not.toContain('<button');
});

test('a role scope alone locks the row while ordinary databases keep their controls', () => {
  expect(show(source, grant('selected', true))).not.toContain('<button');
  const html = show(source, NO_GRANTS);
  expect(html).toContain('aria-pressed="true"');
  expect(html).not.toContain('/settings/databases/7/fields');
});

function editor(name: string) {
  const folder = { id: 2, name, path_only: false, folders: [], dashboards: [] };
  const index = indexFolders([{ ...folder, id: 1, name: 'Project', folders: [folder] }]);
  const role = { id: 3, name: 'Readers', is_admin: false, users: 0, folders: [{ folder_id: 2, can_build: false }], databases: [] };
  const data = { index, roles: [role], users: [], databases: [] };
  const router = createMemoryRouter([{ path: '/', element: <RoleEditor data={data} role={role} /> }]);
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

test.each(['تقارير المبيعات', 'QuarterlySalesReports'])('narrow rows give %s its own line before the permission buttons', (name) => {
  const html = editor(name);
  const row = html.slice(html.lastIndexOf('<li', html.indexOf('</li>')), html.indexOf('</li>'));
  expect(row).toContain(`>${name}</span>`);
  expect(row).toContain('wrap-anywhere');
  expect(row).toContain('@max-[360px]:grid-cols-1');
  expect(row).toContain(`role="radiogroup" aria-label="${name}"`);
  expect(row).toContain('@max-[220px]:grid-cols-1');
  expect(row.match(/role="radio"/g)).toHaveLength(3);
  expect(html).toMatch(/<label class="[^"]*min-w-0[^"]*">.*?type="search"/);
  expect(html).toContain('@max-[260px]:flex-col');
});

test('narrow save actions stack after the content without a sticky overlay', () => {
  const html = editor('Orders');
  const footer = html.slice(html.lastIndexOf('<footer'));
  expect(footer).toContain('max-[320px]:grid-cols-1');
  expect(footer).not.toMatch(/sticky|fixed|absolute/);
  expect(footer.match(/min-h-11/g)).toHaveLength(2);
  expect(footer).toContain(t('action.cancel'));
  expect(footer).toContain(t('roles.save'));
});
