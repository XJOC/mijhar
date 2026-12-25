import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router';
import { expect, test, vi } from 'vitest';

import { plural, t } from '../../../i18n';
import { indexFolders } from './folderIndex';
import { NO_GRANTS, type Grants } from './grants';
import { focusResult, RoleEditor, SaveResult } from './RoleEditor';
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
      <SideColumn holders={[]} databases={[database]} grants={grants} builds={false} blind={false} onChange={vi.fn()} />
    </MemoryRouter>,
  );
}

test('the role sees selected fields for browsing even when the administrator has SQL', () => {
  const html = show(adminView, grant('selected', true));
  expect(html).toContain(t('fieldRow.selected'));
  expect(html).not.toContain(t('fieldRoles.withSql'));
  expect(html).not.toContain('<button');
  expect(html).toContain('href="/settings/databases/7/fields"');
});

test('all fields retains the role’s own authoring level', () => {
  expect(show(adminView, grant('all', true))).toContain(t('fieldRoles.builder'));
  expect(show({ ...adminView, builder_only: true }, grant('all', false))).toContain(t('fieldRoles.withSql'));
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
  expect(html).toContain(t('fieldRoles.builder'));
  expect(html).toContain('1/1');
  expect(html).not.toContain('<button');
});

test('the way to limit a source by table and column is offered while one can still be limited', () => {
  // The only one is opened at once; with several the list of databases is where one is picked.
  expect(show(source, NO_GRANTS)).toMatch(new RegExp(`href="/settings/databases/7/fields"[^>]*>${t('fieldNav.choose')}<`));
  const two = renderToStaticMarkup(
    <MemoryRouter>
      <SideColumn holders={[]} databases={[source, { ...source, id: 8 }]} grants={NO_GRANTS} builds={false} blind={false} onChange={vi.fn()} />
    </MemoryRouter>,
  );
  expect(two).toContain('href="/settings/databases"');
  expect(show(adminView, NO_GRANTS)).not.toContain(t('fieldNav.choose'));
  expect(show({ ...source, kind: 'postgres' }, NO_GRANTS)).not.toContain(t('fieldNav.choose'));
});

test('a role scope alone locks the row while ordinary databases keep their controls', () => {
  expect(show(source, grant('selected', true))).not.toContain('<button');
  const html = show(source, NO_GRANTS);
  expect(html).toContain('aria-pressed="true"');
  expect(html).not.toContain(t('fieldRow.none'));
});

function editor(name: string, saved = false, builds = false) {
  const folder = { id: 2, name, path_only: false, folders: [], dashboards: [] };
  const index = indexFolders([{ ...folder, id: 1, name: 'Project', folders: [folder] }]);
  const role = { id: 3, name: 'Branch readers', is_admin: false, users: 0, folders: [{ folder_id: 2, can_build: builds }], databases: [] };
  const data = { index, roles: [role], users: [], databases: [] };
  const router = createMemoryRouter([{ path: '/', element: <RoleEditor data={data} role={role} /> }], {
    initialEntries: [{ pathname: '/', state: { saved } }],
  });
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

test('the role name counter stays on one line even when the input must shrink', () => {
  const counter = editor('Orders', true).match(/<span class="([^"]+)"><bdi dir="ltr">14\/60<\/bdi><\/span>/);
  expect(counter?.[1]).toContain('shrink-0');
  expect(counter?.[1]).toContain('whitespace-nowrap');
});

test.each(['تقارير المبيعات', 'QuarterlySalesReports'])('narrow rows give %s its own line before the permission buttons', (name) => {
  const html = editor(name);
  const row = html.slice(html.lastIndexOf('<li', html.indexOf('</li>')), html.indexOf('</li>'));
  expect(row).toContain(`>${name}</span>`);
  expect(row).toContain('wrap-anywhere');
  expect(row).toContain('@max-[400px]:grid-cols-1');
  expect(row).toContain(`role="radiogroup" aria-label="${name}"`);
  expect(row).toContain('@max-[220px]:grid-cols-1');
  expect(row.match(/role="radio"/g)).toHaveLength(3);
  expect(html).toMatch(/<label class="[^"]*min-w-0[^"]*">.*?type="search"/);
  expect(html).toContain('@max-[260px]:flex-col');
});

test('what building allows is told once the role builds somewhere', () => {
  expect(editor('Orders')).not.toContain(t('roles.builder_title'));
  expect(editor('Orders', false, true)).toContain(t('roles.builder_title'));
});

test('narrow save actions stack after the content without a sticky overlay', () => {
  const html = editor('Orders');
  const footer = html.slice(html.lastIndexOf('<footer'), html.lastIndexOf('</footer>'));
  expect(footer).toContain('max-[320px]:grid-cols-1');
  expect(footer).not.toMatch(/sticky|fixed|absolute/);
  expect(footer.match(/min-h-11/g)).toHaveLength(2);
  expect(footer).toContain(t('action.cancel'));
  expect(footer).toContain(t('roles.save'));
});

test('the editor renders a single result on arrival after creating a role', () => {
  expect(editor('Orders')).not.toContain(t('roles.saved_unused'));
  const html = editor('Orders', true);
  expect(html.split(t('roles.saved_unused'))).toHaveLength(2);
  expect(html).toContain(t('roles.people_page'));
});

test('a save result focuses once and scrolls clear of the page header', () => {
  const matches = vi.fn<HTMLElement['matches']>().mockReturnValueOnce(false).mockReturnValue(true);
  const result = {
    focus: vi.fn<HTMLElement['focus']>(),
    scrollIntoView: vi.fn<HTMLElement['scrollIntoView']>(),
    matches: matches as typeof matches & HTMLElement['matches'],
  };
  focusResult(result);
  focusResult(null);
  focusResult(result);
  expect(matches).toHaveBeenCalledWith(':focus');
  expect(result.focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
  expect(result.scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'center', inline: 'nearest' });
});

test('success with its effect, failure and conflict each have one focused announcement', () => {
  const cases = [
    { error: null, stale: false, message: plural('roles.saved_applies', 1, '1') },
    { error: new Error(), stale: false, message: t('errors.network') },
    { error: new Error(), stale: true, message: t('fieldRow.conflict') },
  ];
  for (const { error, stale, message } of cases) {
    const html = renderToStaticMarkup(<SaveResult notice="saved" holders={1} error={error} stale={stale} />);
    expect(html.split(message)).toHaveLength(2);
    expect(html).toContain('tabindex="-1"');
    expect(html).toMatch(/aria-labelledby="([^"]+)".*id="\1"/);
    expect(html).not.toMatch(/aria-live|role="(alert|status)"/);
    if (stale) expect(html).toContain(t('fieldRow.reload'));
  }
});
