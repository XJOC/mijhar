import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';

import { t } from '../../../i18n';
import type { Decision, Settings } from './api';
import { verifiedTables } from './decisions';
import { RoleChoice } from './RoleChoice';
import { makeDraft, RoleDecisions } from './RoleDecisions';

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
  const render = (...items: Decision[]) => renderToStaticMarkup(
    <RoleDecisions projectId={5} settings={settings} changes={changes(...items)} onChange={vi.fn()} />,
  );
  const html = render();
  expect(html.match(/<fieldset/g)).toHaveLength(1);
  expect(html.match(/aria-expanded=/g)).toHaveLength(2);
  expect(html).toContain('Alpha');
  expect(html).not.toContain('picker-mounted');
  expect(render({ role_id: 2, mode: 'all' })).toContain(t('fieldRoles.future'));
  expect(render(builder, { ...sql, builder_only: undefined })).toContain(t('fieldRoles.future'));
  expect(render({ ...selected, tables: [] })).toContain(t('fieldRoles.pick'));
  expect(render({ ...selected, tables: [] })).not.toContain('picker-mounted');
});

test('SQL editing requires all fields, future access and an eligible role', () => {
  const editor = (decision: Decision) => {
    const role = settings.roles.find(item => item.id === decision.role_id);
    if (!role) throw new Error('Missing fixture');
    return renderToStaticMarkup(<RoleChoice settings={settings} role={role} decision={decision}
      projectId={5} onChange={vi.fn()} />);
  };
  expect(editor(builder)).not.toContain(t('fieldRoles.sql'));
  expect(editor({ role_id: 3, mode: 'all' })).not.toContain(t('fieldRoles.sql'));
  expect(editor(sql)).toContain(t('fieldRoles.sql'));
  expect(editor(selected)).toContain(t('fieldRoles.read'));
  expect(editor(selected)).not.toContain(t('fieldRoles.sql'));
});

test('draft rejects selections beyond the server table and column limits', () => {
  const many = Array.from({ length: 65 }, (_, i) => ({ name: String(i), columns: ['id'] }));
  const wide = [{ name: 'wide', columns: Array.from({ length: 513 }, (_, i) => String(i)) }];
  expect(makeDraft(settings, changes({ ...selected, tables: many }, sql))).toBeNull();
  expect(makeDraft(settings, changes({ ...selected, tables: wide }, sql))).toBeNull();
});

test('the column toggle describes full row exposure before the picker opens', () => {
  const html = renderToStaticMarkup(
    <RoleDecisions projectId={5} settings={settings} changes={changes({ ...selected, tables: [] })}
      onChange={vi.fn()} />,
  );
  const warning = html.match(/<p id="([^"]+)"[^>]*><strong>([^<]+)<\/strong>/);
  expect(warning?.[2]).toContain('JSON');
  expect(html).toContain(`aria-describedby="${warning?.[1]}"`);
  expect(html.indexOf('JSON')).toBeLessThan(html.indexOf(t('fieldRoles.pick')));
  expect(html).not.toContain('picker-mounted');
});
