import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';

import { t } from '../../../i18n';
import type { Decision, Settings } from './api';
import { grows, makeDraft, missing, unchanged, verifiedTables } from './decisions';
import { RoleChoice } from './RoleChoice';
import { RoleDecisions, waiting } from './RoleDecisions';

vi.mock('./FieldPicker', () => ({ FieldPicker: () => <div>picker-mounted</div> }));
vi.mock('./api', () => ({ readSettings: vi.fn() }));

const settings: Settings = {
  state: 'legacy', revision: 7,
  roles: [
    { id: 1, name: 'Alpha', users: 0, mode: 'none' },
    { id: 2, name: 'Beta', users: 3, mode: 'all', builder_only: true },
    { id: 3, name: 'Gamma', users: 1, mode: 'all', builder_only: false },
  ],
};
const none: Decision = { role_id: 1, mode: 'none' };
const builder: Decision = { role_id: 2, mode: 'all', builder_only: true };
const sql: Decision = { role_id: 3, mode: 'all', builder_only: false };
const tables = [{ name: 'orders', columns: ['city'] }];
const selected: Decision = { role_id: 2, mode: 'selected', builder_only: true, tables };
const changes = (...items: Decision[]) => new Map(items.map(item => [item.role_id, item]));

function show(view: ReactNode) {
  return renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{view}</QueryClientProvider>);
}

/** The list as the page opens it: on the first role that still waits. */
function list(...items: Decision[]) {
  const chosen = changes(...items);
  return show(
    <RoleDecisions projectId={5} settings={settings} changes={chosen} open={waiting(settings, chosen)[0]?.id}
      onOpen={vi.fn()} onChange={vi.fn()} onKeep={vi.fn()} onSaved={vi.fn()} />,
  );
}

test('activation fills only missing non-grants and requires explicit existing grants', () => {
  expect(makeDraft(settings, changes(builder))).toBeNull();
  expect(makeDraft(settings, changes(sql, builder))).toEqual({ revision: 7, roles: [none, builder, sql] });
  expect(makeDraft(settings, changes(selected, { ...sql, builder_only: true }))?.roles[1]).toEqual(selected);
  expect(makeDraft(settings, changes(builder, sql, { ...selected, role_id: 1 }))).toBeNull();
  expect(makeDraft(settings, changes({ ...builder, builder_only: false }, sql))).toBeNull();
  expect(makeDraft(settings, changes({ role_id: 2, mode: 'all' }, sql))).toBeNull();
});

test('protected edits are partial and suspension requires every role again', () => {
  const source: Settings = { ...settings, state: 'protected' };
  const suspended: Settings = { ...settings, state: 'suspended' };
  expect(makeDraft(source, changes())).toBeNull();
  expect(makeDraft(source, changes(selected))).toEqual({ revision: 7, roles: [selected] });
  expect(makeDraft(source, changes({ ...builder, role_id: 1 }))?.roles).toHaveLength(1);
  expect(makeDraft(suspended, changes(builder, sql))).toBeNull();
  expect(makeDraft(suspended, changes(none, selected, sql))?.roles).toEqual([none, selected, sql]);
});

test('rejects malformed modes, unknown or mismatched roles and ambiguous columns', () => {
  const source: Settings = { ...settings, state: 'protected' };
  for (const item of [
    { ...selected, builder_only: false }, { ...selected, tables: [] },
    { ...selected, tables: [...tables, ...tables] }, { ...selected, role_id: 99 },
    { ...selected, tables: [{ name: 'orders', columns: ['city', 'city'] }] },
    { ...selected, tables: [{ name: 'orders', columns: [] }] },
    { ...none, builder_only: true }, { ...builder, tables },
  ]) expect(makeDraft(source, changes(item))).toBeNull();
  expect(makeDraft(source, new Map([[1, selected]]))).toBeNull();
});

test('only matching role details at the same revision can seed the picker', () => {
  const role = { id: 2, name: 'Beta', users: 3, mode: 'selected' as const, builder_only: true };
  const source: Settings = { ...settings, state: 'protected', roles: [role] };
  const detail = { ...source, roles: [{ ...role, tables }] };
  expect(verifiedTables(source, role, detail)).toEqual(tables);
  expect(verifiedTables(source, role, { ...detail, revision: 8 })).toBeNull();
  expect(verifiedTables(source, role, { ...detail, state: 'suspended' })).toBeNull();
  expect(verifiedTables(source, role, source)).toBeNull();
  expect(verifiedTables(source, role, { ...detail, roles: [{ ...role, id: 3, tables }] })).toBeNull();
});

test('one task opens at the first missing grant, without mounting the catalog', () => {
  const html = list();
  expect(html.match(/<fieldset/g)).toHaveLength(1);
  expect(html.match(/aria-expanded=/g)).toHaveLength(2);
  // A role that never used the database has nothing to choose now, and is named once under the others.
  expect(html).toContain('Alpha');
  expect(html).not.toContain('picker-mounted');
  expect(list({ role_id: 2, mode: 'all' })).toContain(t('fieldRoles.future'));
  expect(list(builder, { role_id: 3, mode: 'all' })).toContain(t('fieldRoles.future'));
  expect(list({ ...selected, tables: [] })).toContain(t('fieldRoles.pick'));
  expect(list({ ...selected, tables: [] })).not.toContain('picker-mounted');
});

test('SQL editing requires all fields, future access and an eligible role', () => {
  const editor = (decision: Decision) => {
    const role = settings.roles.find(item => item.id === decision.role_id);
    if (!role) throw new Error('Missing fixture');
    return show(<RoleChoice settings={settings} role={role} decision={decision}
      projectId={5} onChange={vi.fn()} onKeep={vi.fn()} />);
  };
  expect(editor(builder)).not.toContain(t('fieldRoles.sql'));
  expect(editor({ role_id: 3, mode: 'all' })).not.toContain(t('fieldRoles.sql'));
  expect(editor(sql)).toContain(t('fieldRoles.sql'));
  expect(editor(selected)).toContain(t('fieldRoles.selected_text'));
  expect(editor(selected)).not.toContain(t('fieldRoles.sql'));
});

test('draft rejects selections beyond the server table and column limits', () => {
  const many = Array.from({ length: 65 }, (_, i) => ({ name: String(i), columns: ['id'] }));
  const wide = [{ name: 'wide', columns: Array.from({ length: 513 }, (_, i) => String(i)) }];
  expect(makeDraft(settings, changes({ ...selected, tables: many }, sql))).toBeNull();
  expect(makeDraft(settings, changes({ ...selected, tables: wide }, sql))).toBeNull();
});

test('the column toggle describes full row exposure before the picker opens', () => {
  const html = list({ ...selected, tables: [] });
  const warning = html.match(/<p id="([^"]+)"[^>]*><strong[^>]*>([^<]+)<\/strong>/);
  expect(warning?.[2]).toContain('JSON');
  expect(html).toContain(`aria-describedby="${warning?.[1]}"`);
  expect(html.indexOf('JSON')).toBeLessThan(html.indexOf(t('fieldRoles.pick')));
  expect(html).not.toContain('picker-mounted');
});

test('a role says what it still waits for, one thing at a time', () => {
  const [alpha, beta] = settings.roles;
  if (!alpha || !beta) throw new Error('Missing fixture');
  expect(missing('legacy', alpha)).toBeNull();
  expect(missing('legacy', beta)).toBe('choice');
  expect(missing('legacy', beta, { role_id: 2, mode: 'all' })).toBe('future');
  expect(missing('legacy', beta, { role_id: 2, mode: 'selected' })).toBe('columns');
  expect(missing('legacy', beta, selected)).toBeNull();
  // Protected, only a change that is not finished waits. Opening again asks for every role.
  expect(missing('protected', beta)).toBeNull();
  expect(missing('suspended', alpha)).toBe('choice');
  expect(waiting(settings, changes(builder)).map((role) => role.id)).toEqual([3]);
});

test('what equals the saved permission is no change, and columns are compared by the server alone', () => {
  const [alpha, beta] = settings.roles;
  if (!alpha || !beta) throw new Error('Missing fixture');
  expect(unchanged(beta)).toBe(true);
  expect(unchanged(beta, builder)).toBe(true);
  expect(unchanged(beta, { ...builder, builder_only: false })).toBe(false);
  expect(unchanged(alpha, none)).toBe(true);
  expect(unchanged({ ...beta, mode: 'selected' }, selected)).toBe(false);
  expect(grows(beta, { ...builder, builder_only: false })).toBe(true);
  expect(grows(alpha, { ...selected, role_id: 1 })).toBe(true);
  expect(grows(beta, selected)).toBe(false);
  expect(grows(beta)).toBe(false);
});

test('while protected a role stands on what is saved, without agreeing to it again', () => {
  const role = settings.roles[1];
  if (!role) throw new Error('Missing fixture');
  const editor = (state: Settings['state']) => show(
    <RoleChoice projectId={5} settings={{ ...settings, state }} role={role} decision={undefined} onChange={vi.fn()} onKeep={vi.fn()} />,
  );
  expect(editor('protected').match(/checked=""/g)).toHaveLength(1);
  expect(editor('protected')).not.toContain(t('fieldRoles.future'));
  expect(editor('protected')).toContain(t('fieldRoles.sql'));
  // Turning the protection on and opening again ask for each role anew; what it has is only marked.
  expect(editor('legacy')).not.toContain('checked=""');
  expect(editor('legacy')).toContain(`>${t('fieldRoles.note_now')}</`);
  expect(editor('suspended')).toContain(`>${t('fieldRoles.note_saved')}</`);
});
