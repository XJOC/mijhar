import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { User, WorkspaceDatabase, WrittenRole } from '../../../api/types';
import { t } from '../../../i18n';
import { fill } from '../../dashboards/drill';
import { quoted } from '../roles/sentence';
import { DATABASES, INDEX } from '../roles/testTree';
import { PersonAccess } from './PersonAccess';

const user: User = { id: 2, name: 'Alex', email: 'a@example.org', role_id: 4, role: 'viewer', is_active: true, has_password: true, is_linked: false, joined_by_sign_in: false };
const role: WrittenRole = { id: 4, name: 'Reports', users: 1, is_admin: false, folders: [], databases: [] };

function show(changes: Partial<WrittenRole>, active = true, databases: WorkspaceDatabase[] = DATABASES) {
  return renderToStaticMarkup(
    <PersonAccess user={{ ...user, is_active: active }} role={{ ...role, ...changes }} databases={databases} index={INDEX} onClose={() => undefined} />,
  );
}

test('names on the way to a grant give no access to their own content or siblings', () => {
  const html = show({ folders: [{ folder_id: 11, can_build: false }] });
  expect(html).toContain('Shop');
  expect(html).toContain(t('users.access_path_hint'));
  expect(html).toContain('Monthly');
  expect(html).toContain(fill(t('access.from'), { name: quoted('Sales') }));
  expect(html).not.toContain('Customers');
  expect(html).not.toContain('Stock');
  expect(html).toContain(t('roles.level.view'));
  expect(html).toContain(t('users.access_no_database'));
  expect(html).not.toContain('Production');
});

test('building in one subtree does not change the rest of the project', () => {
  const html = show({
    folders: [{ folder_id: 1, can_build: false }, { folder_id: 11, can_build: true }],
    databases: [{ project_id: 1 }, { project_id: 2 }],
  });
  expect(html).toContain(t('roles.level.view'));
  expect(html).toContain(t('roles.level.build'));
  expect(html).not.toContain(t('users.access_path_hint'));
  expect(html).toContain(t('users.access_mysql'));
  expect(html).toContain(t('users.access_sql'));
});

test('table access alone does not imply creation and disabled sources have no actions', () => {
  const grants = { databases: [{ project_id: 1 }] };
  const html = show(grants);
  expect(html).toContain(t('users.access_tables'));
  expect(html).not.toContain(t('users.access_mysql'));
  expect(html).not.toContain('Archive');
  const paused = show(grants, true, DATABASES.map((db) => ({ ...db, is_active: false })));
  expect(paused).toContain(t('projects.inactive'));
  expect(paused).not.toContain(t('users.access_tables'));
});

test('the administrator has the full tree without explicit grants', () => {
  const html = show({ is_admin: true });
  expect(html).toContain(t('users.access_admin'));
  expect(html).toContain('Monthly');
  expect(html).toContain('Stock');
  expect(html).toContain('Archive');
  expect(html).not.toContain(t('users.access_path_hint'));
});

test('inactive people and empty roles are explained without offering any change', () => {
  const html = show({}, false);
  expect(html).toContain(t('users.access_inactive'));
  expect(html).toContain(t('users.access_empty'));
  expect(html).not.toContain('<select');
  expect(html).not.toContain('<input');
});

test('an administrator still manages an empty workspace', () => {
  const html = renderToStaticMarkup(
    <PersonAccess user={user} role={{ ...role, is_admin: true }} databases={[]} index={{ nodes: new Map(), ids: [], roots: [] }} onClose={() => undefined} />,
  );
  expect(html).toContain(t('users.access_admin'));
  expect(html).not.toContain(t('users.access_empty'));
  expect(html).toContain(user.email);
});

test('a limited grant means visual questions for MySQL and browsing for other engines', () => {
  const html = show({
    folders: [{ folder_id: 1, can_build: true }],
    databases: [{ project_id: 1, builder_only: true }, { project_id: 2, builder_only: true }],
  });
  expect(html).toContain(t('users.access_builder'));
  expect(html).toContain(t('users.access_tables'));
  expect(html).not.toContain(t('users.access_mysql'));
  expect(html).not.toContain(t('users.access_sql'));
});

test('selected fields never grant the builder, even with folder build access', () => {
  const databases = DATABASES.map((db) => ({ ...db, field_scope: 'all' as const }));
  const selected = { project_id: 1, builder_only: true, field_scope: 'selected' as const };
  const folders = [{ folder_id: 1, can_build: true }];
  for (const grants of [[], folders]) {
    const html = show({ folders: grants, databases: [selected] }, true, databases);
    expect(html).toContain('تصفّح الحقول المحددة وتصديرها فقط');
    expect(html).not.toContain(t('users.access_builder'));
    expect(html).not.toContain(t('users.access_mysql'));
  }
  expect(show({ folders, databases: [{ ...selected, field_scope: 'all' }] })).toContain(t('users.access_builder'));
});

test('suspension stops database actions even for an administrator', () => {
  const databases = DATABASES.map((db) => ({ ...db, field_suspended: true }));
  const html = show({ is_admin: true }, true, databases);
  expect(html).toContain('الوصول غير متاح حاليًا');
  expect(html).not.toContain(t('users.access_mysql'));
  expect(html).not.toContain(t('users.access_sql'));
});

test('the access summary can be scrolled by keyboard and narrow paths stack above their level', () => {
  const html = show({ folders: [{ folder_id: 11, can_build: false }] });
  expect(html).toMatch(/<div[^>]*role="region"[^>]*tabindex="0"/i);
  expect(html).toContain(`aria-label="${t('users.show_access')}"`);
  expect(html).toMatch(/<li[^>]*max-\[320px\]:flex-col/);
});
