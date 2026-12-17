import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import { t } from '../../../i18n';
import { NO_GRANTS, type Grants } from './grants';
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
