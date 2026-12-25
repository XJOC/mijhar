import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';

import { ApiError } from '../../../api/client';
import { plural, t } from '../../../i18n';
import { confirmFields, previewFields, type Draft, type Preview, type Role, type Settings } from './api';
import { ImpactList } from './ImpactList';
import { startReview, type Review } from './useFieldReview';

vi.mock('./api', () => ({ previewFields: vi.fn(), confirmFields: vi.fn() }));

const draft: Draft = { revision: 3, roles: [{ role_id: 7, mode: 'none' }] };
const item = { kind: 'dashboard', id: 8, role_id: 7, title: 'Sample', effect: 'hide', count: 4 };
const first: Preview = { impact: { items: [item], total: 2 }, next: 'more', review: null };
const last: Preview = { impact: { items: [item], total: 2 }, next: null, review: 'final' };
const empty: Preview = { impact: { items: [], total: 0 }, next: null, review: 'empty' };
const saved = vi.fn();
/** No name was written for anything. */
const names = new Map();

function setup() {
  let current: Review = { status: 'loading' };
  const seen: Review['status'][] = [];
  const dispose = startReview(5, draft, (value) => { current = value; seen.push(value.status); }, saved);
  return { read: (): Review => current, seen, dispose };
}

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

test('reads every part before it shows one list, and requires both approvals before a single write', async () => {
  vi.mocked(previewFields).mockResolvedValueOnce(first).mockResolvedValueOnce(last);
  vi.mocked(confirmFields).mockResolvedValue({ revision: 4 });
  const { read, seen, dispose } = setup();
  await vi.waitFor(() => expect(read().status).toBe('ready'));
  expect(seen).toEqual(['loading', 'ready']);
  expect(previewFields).toHaveBeenCalledTimes(2);
  expect(previewFields).toHaveBeenLastCalledWith(5, draft, 'more');
  const end = read();
  if (end.status !== 'ready') throw new Error('Missing review');
  expect(end.items).toEqual([item, item]);
  await end.save(true, false);
  await end.save(false, true);
  expect(confirmFields).not.toHaveBeenCalled();
  await Promise.all([end.save(true, true), end.save(true, true)]);
  expect(confirmFields).toHaveBeenCalledExactlyOnceWith(5, draft, 'final');
  expect(saved).toHaveBeenCalledTimes(1);
  dispose();
});

test('a conflict discards the preview and retry starts over without repeating PUT', async () => {
  const whole = { ...last, impact: { items: [item], total: 1 } };
  vi.mocked(previewFields).mockResolvedValueOnce(whole).mockResolvedValueOnce({ ...whole, review: 'second' });
  vi.mocked(confirmFields).mockRejectedValueOnce(new ApiError(409, 'conflict'));
  const { read, dispose } = setup();
  await vi.waitFor(() => expect(read().status).toBe('ready'));
  const end = read();
  if (end.status !== 'ready') throw new Error('Missing review');
  await end.save(true, true);
  const failed = read();
  if (failed.status !== 'failed') throw new Error('Expected conflict');
  expect(failed.conflict).toBe(true);
  expect(failed).not.toHaveProperty('items');
  await failed.retry();
  await end.save(true, true);
  expect(read().status).toBe('ready');
  expect(confirmFields).toHaveBeenCalledTimes(1);
  expect(saved).not.toHaveBeenCalled();
  dispose();
});

test('a conflict on a later part shows none of the list and prevents confirmation', async () => {
  vi.mocked(previewFields).mockResolvedValueOnce(first).mockRejectedValueOnce(new ApiError(409, 'conflict'));
  const { read, dispose } = setup();
  await vi.waitFor(() => expect(read().status).toBe('failed'));
  expect(read()).toMatchObject({ status: 'failed', conflict: true });
  expect(read()).not.toHaveProperty('items');
  expect(read()).not.toHaveProperty('save');
  expect(confirmFields).not.toHaveBeenCalled();
  dispose();
});

test('a changed total cannot authorize a partial preview', async () => {
  vi.mocked(previewFields).mockResolvedValueOnce(first).mockResolvedValueOnce(empty);
  const { read, dispose } = setup();
  await vi.waitFor(() => expect(read().status).toBe('failed'));
  expect(read()).not.toHaveProperty('items');
  dispose();
});

test('discarding a draft ignores a late part and asks for no more', async () => {
  let answer: (page: Preview) => void = () => undefined;
  vi.mocked(previewFields).mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
  const { read, dispose } = setup();
  await vi.waitFor(() => expect(previewFields).toHaveBeenCalledTimes(1));
  dispose();
  answer(first);
  await Promise.resolve();
  expect(read()).toEqual({ status: 'loading' });
  expect(previewFields).toHaveBeenCalledTimes(1);
});

test('expiry removes the preview and invalidates even a captured save action', async () => {
  vi.useFakeTimers();
  vi.mocked(previewFields).mockResolvedValueOnce(empty);
  const { read, dispose } = setup();
  await vi.advanceTimersByTimeAsync(1);
  const end = read();
  if (end.status !== 'ready') throw new Error('Missing review');
  await vi.advanceTimersByTimeAsync(600_000);
  expect(read().status).toBe('failed');
  await end.save(true, true);
  expect(confirmFields).not.toHaveBeenCalled();
  dispose();
});

test('shows the affected role, content and loss without exposing the cursor', () => {
  const roles = [{ id: 7, name: 'Analysts', users: 4, mode: 'none' as const }];
  const html = renderToStaticMarkup(<ImpactList items={first.impact.items} settings={{ roles, revision: 3, state: 'protected' }} draft={draft} adminRole={1} names={names} />);
  expect(html).toContain('Analysts');
  expect(html).toContain('Sample');
  expect(html).toContain(t('fieldImpact.hide'));
  expect(html).not.toContain('more');
});

function renderItems(items: Preview['impact']['items']) {
  const roles = [{ id: 7, name: 'Builders', users: 1, mode: 'none' as const }];
  return renderToStaticMarkup(<ImpactList items={items} settings={{ roles, revision: 3, state: 'protected' }} draft={draft} adminRole={1} names={names} />);
}

test.each(['dashboard', 'placement', 'question', 'filter'])('%s distinguishes new access from retained access', (kind) => {
  const row = { ...item, kind, count: 1 };
  const gained = renderItems([{ ...row, effect: 'gain' }]);
  const retained = renderItems([{ ...row, effect: 'keep' }]);
  expect(gained).toContain(t('fieldImpact.gain'));
  expect(gained).not.toContain(t('fieldImpact.keep'));
  expect(gained).not.toContain('text-down');
  expect(retained).toContain(t('fieldImpact.keep'));
  expect(retained).not.toContain(t('fieldImpact.gain'));
});

test('losing only a restorable question shows one affected builder and a role that loses content', () => {
  const question = { ...item, kind: 'question', title: 'Archived sample', count: 1 };
  const role = { ...item, kind: 'role', id: 7, title: 'Builders', count: 1 };
  const html = renderItems([question, role]);
  expect(html).toContain(question.title);
  expect(html).toContain(t('fieldImpact.hide'));
  // Its permission on the database stays as it was, and only the content goes.
  expect(html).toContain(t('fieldImpact.contentLoss'));
  expect(html).not.toContain(t('fieldImpact.reduced'));
  expect(html).not.toContain(t('fieldImpact.unchanged'));
  // The people are counted once, beside the role.
  expect(html.split(plural('roles.people', 1, '1'))).toHaveLength(2);
});

test('a role with a gain is not marked unchanged or reduced', () => {
  // The server says only that it loses nothing.
  const html = renderItems([{ ...item, effect: 'gain' }, { ...item, kind: 'role', id: 7, effect: 'keep', count: 1 }]);
  expect(html).toContain(t('fieldImpact.more'));
  const wider = renderRole([{ role_id: 7, mode: 'all', builder_only: true }], { ...previous, mode: 'none', builder_only: null }, 'protected', 'keep');
  expect(wider).toContain(t('fieldImpact.more'));
  expect(html).not.toContain(t('fieldImpact.unchanged'));
  expect(html).not.toContain(t('fieldImpact.reduced'));
});

test('a viewer without trash access retains a no-loss summary', () => {
  const html = renderItems([{ ...item, kind: 'role', id: 7, effect: 'keep', count: 1 }]);
  expect(html).toContain(t('fieldImpact.unchanged'));
  expect(html).not.toContain(t('fieldImpact.reduced'));
});

test('a deleted dashboard is named once, and not again for its filters and cards', () => {
  const html = renderItems([
    { ...item, kind: 'filter', count: 0 },
    { ...item, kind: 'placement', count: 0 },
    { ...item, count: 1 },
  ]);
  expect(html.split('Sample')).toHaveLength(2);
  expect(html).toContain(t('fieldImpact.dashboard'));
  expect(html).not.toContain(t('fieldImpact.filter'));
  expect(html).not.toContain(t('fieldImpact.placement'));
});

const previous: Role = { id: 7, name: 'Builders', mode: 'all', builder_only: false, users: 1 };

function renderRole(roles: Draft['roles'], role = previous, state: Settings['state'] = 'protected', effect = 'hide') {
  const summary = { ...item, id: role.id, role_id: role.id, kind: 'role', title: role.name, count: role.users, effect };
  return renderToStaticMarkup(
    <ImpactList items={[summary]} settings={{ roles: [role], state, revision: 3 }} draft={{ revision: 3, roles }} adminRole={1} names={names} />,
  );
}

test('the list opens on its heading, clear of both header rows, with the reason under the roles', () => {
  const html = renderRole([]);
  const [start, roles, warning] = ['<h2', '<ol', t('fieldImpact.warning')].map((part) => html.indexOf(part));
  expect(start).toBeGreaterThanOrEqual(0);
  expect(roles).toBeGreaterThan(start ?? 0);
  expect(warning).toBeGreaterThan(roles ?? 0);
  const heading = html.slice(start, roles);
  expect(heading).toContain('tabindex="-1"');
  expect(heading).toContain('max-phone:scroll-mt-16');
  expect(heading).toContain('max-[320px]:scroll-mt-28');
  expect(html).toContain(t('fieldImpact.dependencies'));
  expect(html).not.toContain(t('fieldImpact.empty'));
  const none = renderToStaticMarkup(<ImpactList items={[]} settings={{ roles: [previous], state: 'protected', revision: 3 }} draft={draft} adminRole={1} names={names} />);
  expect(none).toContain(t('fieldImpact.empty'));
  expect(none).not.toContain(t('fieldImpact.warning'));
});

test('the admin, whom the settings do not list, is named and loses nothing', () => {
  const own = { ...item, role_id: 1, effect: 'keep' };
  const html = renderItems([own, { ...own, kind: 'assistant' }]);
  expect(html).toContain(`<bdi>${t('role.admin')}</bdi>`);
  expect(html).toContain(t('fieldImpact.unchanged'));
  expect(html).not.toContain(t('fieldImpact.otherRole'));
  expect(renderItems([{ ...own, role_id: 9 }])).toContain(t('fieldImpact.otherRole'));
});

test('a board the admin loses too is said of them, among those who lose', () => {
  // A board whose sources cannot be proved closes for everyone, and nothing is sent about the admin's role itself.
  const own = { ...item, role_id: 1, effect: 'hide' };
  const html = renderItems([own]);
  expect(html).toContain(t('fieldImpact.contentLoss'));
  expect(html).not.toContain(t('fieldImpact.still'));
  expect(html).not.toContain(t('fieldImpact.unchanged'));
  const kept = { ...item, kind: 'role', id: 7, title: 'Builders', effect: 'keep' };
  const both = renderItems([{ ...item, effect: 'gain' }, kept, own]);
  expect(both.indexOf(`<bdi>${t('role.admin')}</bdi>`)).toBeLessThan(both.indexOf('<bdi>Builders</bdi>'));
});

test('the roles something happens to come first, who loses at the top, and the rest are named in one closed line', () => {
  const roles = [
    { ...previous, id: 7, name: 'Kept' }, { ...previous, id: 8, name: 'Wider', mode: 'none' as const, builder_only: null },
    { ...previous, id: 9, name: 'Narrower' },
  ];
  const line = (id: number, effect: string) => ({ ...item, kind: 'role', id, role_id: id, title: roles[id - 7]?.name ?? '', effect });
  const html = renderToStaticMarkup(
    <ImpactList
      items={[line(7, 'keep'), line(8, 'keep'), line(9, 'hide')]} settings={{ roles, state: 'protected', revision: 3 }}
      draft={{ revision: 3, roles: [{ role_id: 8, mode: 'all', builder_only: true }, { role_id: 9, mode: 'none' }] }} adminRole={1} names={names}
    />,
  );
  const [losing, gaining, rest] = ['<bdi>Narrower</bdi>', '<bdi>Wider</bdi>', t('fieldImpact.still')].map((words) => html.indexOf(words));
  expect(losing).toBeGreaterThan(0);
  expect(gaining).toBeGreaterThan(losing ?? 0);
  expect(rest).toBeGreaterThan(gaining ?? 0);
  expect(html.indexOf('<bdi>Kept</bdi>')).toBeGreaterThan(rest ?? 0);
  expect(html).toContain('<details>');
  expect(html).not.toContain('<details open');
  // A role whose own grant changes is never folded away, also when nothing it opens is lost.
  expect(renderRole([{ role_id: 7, mode: 'all', builder_only: true }], previous, 'protected', 'keep')).not.toContain(t('fieldImpact.still'));
});

test('the matching decision removes SQL while preserving all fields and the builder', () => {
  const html = renderRole([{ role_id: 9, mode: 'none' }, { role_id: 7, mode: 'all', builder_only: true }]);
  expect(html).toContain(t('fieldRoles.withSql'));
  expect(html.indexOf(t('fieldRoles.builder'))).toBeGreaterThan(html.indexOf(t('fieldRoles.withSql')));
  expect(html).not.toContain(t('fieldRoles.none'));
});

test('a selected grant names the surviving columns and distinguishes it from denial', () => {
  const tables = [{ name: 'Demo', columns: ['alpha', 'beta'] }];
  const selected = renderRole([{ role_id: 7, mode: 'selected', builder_only: true, tables }]);
  expect(selected).toContain(t('fieldImpact.selected'));
  for (const name of ['Demo', 'alpha', 'beta']) expect(selected).toContain(name);
  const denied = renderRole(draft.roles);
  expect(denied).toContain(t('fieldRoles.withSql'));
  expect(denied).toContain(t('fieldRoles.none'));
  expect(denied).not.toContain(t('fieldImpact.selected'));
});

test('content loss does not imply revocation of a grant omitted from a partial draft', () => {
  const html = renderRole([]);
  expect(html).toContain(t('fieldImpact.contentLoss'));
  expect(html).toContain(t('fieldImpact.retained'));
  expect(html).toContain(t('fieldRoles.withSql'));
  expect(html).toContain(t('fieldImpact.dependencies'));
  expect(html).not.toContain(t('fieldRoles.none'));
});

test('a suspended grant is only a saved scope until reopening', () => {
  const html = renderRole(draft.roles, previous, 'suspended');
  expect(html).toContain(t('fieldImpact.suspended'));
  expect(html).toContain(t('fieldRoles.withSql'));
  expect(html).toContain(t('fieldRoles.none'));
  expect(html).not.toContain(t('fieldImpact.retained'));
});

test.each([
  ['returns', { mode: 'all', builder_only: false }],
  // More than nothing, and less than it had.
  ['reduced', { mode: 'all', builder_only: true }],
  ['reduced', { mode: 'none' }],
] as const)('a role that is let in again is held against what it had: %s', (verdict, decision) => {
  const gained = { ...item, effect: 'gain' };
  const own = { ...item, kind: 'role', id: 7, title: previous.name, effect: verdict === 'returns' ? 'keep' : 'hide' };
  const html = renderToStaticMarkup(
    <ImpactList
      items={decision.mode === 'none' ? [own] : [gained, own]} settings={{ roles: [previous], state: 'suspended', revision: 3 }}
      draft={{ revision: 3, roles: [{ role_id: 7, ...decision }] }} adminRole={1} names={names}
    />,
  );
  for (const words of ['returns', 'reduced', 'more', 'unchanged'] as const) {
    expect(html.includes(`>${t(`fieldImpact.${words}`)}<`)).toBe(words === verdict);
  }
});

test.each([['keep', 'returns'], ['hide', 'reduced']] as const)('only the server can compare two lists of columns: %s', (effect, verdict) => {
  const saved: Role = { ...previous, mode: 'selected', builder_only: true };
  const tables = [{ name: 'orders', columns: ['city'] }];
  const html = renderRole([{ role_id: 7, mode: 'selected', builder_only: true, tables }], saved, 'suspended', effect);
  expect(html).toContain(t(`fieldImpact.${verdict}`));
  expect(html).not.toContain(t(`fieldImpact.${verdict === 'returns' ? 'reduced' : 'returns'}`));
});

test('opened again, a role that had nothing sees more, and the admin gets back what everyone lost', () => {
  const gained = { ...item, effect: 'gain' };
  const render = (role: Role, roles: Draft['roles'], items: Preview['impact']['items']) => renderToStaticMarkup(
    <ImpactList items={items} settings={{ roles: [role], state: 'suspended', revision: 3 }} draft={{ revision: 3, roles }} adminRole={1} names={names} />,
  );
  const nothing: Role = { ...previous, mode: 'none', builder_only: null };
  expect(render(nothing, [{ role_id: 7, mode: 'all', builder_only: true }], [gained])).toContain(t('fieldImpact.more'));
  const admin = render(nothing, [{ role_id: 7, mode: 'none' }], [{ ...gained, role_id: 1 }]);
  expect(admin).toContain(t('fieldImpact.returns'));
  expect(admin).not.toContain(t('fieldImpact.more'));
});

test('what stops is named, and what stays is only counted', () => {
  const alert = { kind: 'alert', id: 1, role_id: null, title: 'Below target', effect: 'stop', count: 1 };
  const html = renderItems([alert, { ...alert, id: 2, title: 'Late orders' }, { ...alert, id: 3, title: 'Quiet', effect: 'keep' }]);
  const lost = html.slice(html.indexOf(t('fieldImpact.channels_title')), html.indexOf(t('fieldImpact.channels_kept')));
  expect(lost).toContain(`${t('fieldImpact.alert')} (2)`);
  expect(lost).toContain('Below target');
  expect(lost).toContain('Late orders');
  expect(html).not.toContain('Quiet');
});

test('what an older server does not name is listed with how many, and what stays as it is only in a quiet line', () => {
  const link = { kind: 'link', id: 1, role_id: null, title: '', effect: 'revoke', count: 1 };
  const html = renderItems([link, { ...link, id: 2 }, { ...link, kind: 'alert', effect: 'keep' }]);
  expect(html).toContain(t('fieldImpact.channels_title'));
  expect(html).toContain(`${t('fieldImpact.link')} (2)`);
  expect(html).toContain(t('fieldImpact.revoke'));
  expect(html.indexOf(t('fieldImpact.alert'))).toBeGreaterThan(html.indexOf(t('fieldImpact.channels_kept')));
  const kept = renderItems([{ ...link, kind: 'alert', effect: 'keep' }]);
  expect(kept).toContain(t('fieldImpact.channels_kept'));
  expect(kept).not.toContain(t('fieldImpact.channels_title'));
});
