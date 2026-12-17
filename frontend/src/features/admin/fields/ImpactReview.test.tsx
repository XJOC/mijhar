import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';

import { ApiError } from '../../../api/client';
import { t } from '../../../i18n';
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

function setup() {
  let current: Review = { status: 'loading' };
  const dispose = startReview(5, draft, (value) => { current = value; }, saved);
  return { read: (): Review => current, dispose };
}

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

test('advances once per page and requires both approvals before a single write', async () => {
  vi.mocked(previewFields).mockResolvedValueOnce(first).mockResolvedValueOnce(last);
  vi.mocked(confirmFields).mockResolvedValue({ revision: 4 });
  const { read, dispose } = setup();
  await vi.waitFor(() => expect(read().status).toBe('more'));
  expect(previewFields).toHaveBeenCalledTimes(1);
  const page = read();
  if (page.status !== 'more') throw new Error('Missing page');
  expect(page).not.toHaveProperty('save');
  const pending = page.next();
  expect(read()).toEqual({ status: 'loading' });
  await page.next();
  await pending;
  expect(previewFields).toHaveBeenCalledTimes(2);
  expect(previewFields).toHaveBeenLastCalledWith(5, draft, 'more');
  const end = read();
  if (end.status !== 'ready') throw new Error('Missing review');
  await end.save(true, false);
  await end.save(false, true);
  expect(confirmFields).not.toHaveBeenCalled();
  await Promise.all([end.save(true, true), end.save(true, true)]);
  expect(confirmFields).toHaveBeenCalledExactlyOnceWith(5, draft, 'final');
  expect(saved).toHaveBeenCalledTimes(1);
  dispose();
});

test('a conflict discards the preview and retry starts over without repeating PUT', async () => {
  vi.mocked(previewFields).mockResolvedValueOnce({ ...last, impact: { items: [item], total: 1 } }).mockResolvedValueOnce(first);
  vi.mocked(confirmFields).mockRejectedValueOnce(new ApiError(409, 'conflict'));
  const { read, dispose } = setup();
  await vi.waitFor(() => expect(read().status).toBe('ready'));
  const end = read();
  if (end.status !== 'ready') throw new Error('Missing review');
  await end.save(true, true);
  const failed = read();
  if (failed.status !== 'failed') throw new Error('Expected conflict');
  expect(failed.conflict).toBe(true);
  expect(failed).not.toHaveProperty('impact');
  await failed.retry();
  await end.save(true, true);
  expect(read().status).toBe('more');
  expect(confirmFields).toHaveBeenCalledTimes(1);
  expect(saved).not.toHaveBeenCalled();
  dispose();
});

test('a conflict on the next page clears the old list and prevents confirmation', async () => {
  vi.mocked(previewFields).mockResolvedValueOnce(first).mockRejectedValueOnce(new ApiError(409, 'conflict'));
  const { read, dispose } = setup();
  await vi.waitFor(() => expect(read().status).toBe('more'));
  const page = read();
  if (page.status !== 'more') throw new Error('Missing page');
  await page.next();
  expect(read()).toMatchObject({ status: 'failed', conflict: true });
  expect(read()).not.toHaveProperty('impact');
  expect(read()).not.toHaveProperty('save');
  expect(confirmFields).not.toHaveBeenCalled();
  dispose();
});

test('a changed total cannot authorize a partial preview', async () => {
  vi.mocked(previewFields).mockResolvedValueOnce(first).mockResolvedValueOnce(empty);
  const { read, dispose } = setup();
  await vi.waitFor(() => expect(read().status).toBe('more'));
  const page = read();
  if (page.status !== 'more') throw new Error('Missing page');
  await page.next();
  expect(read().status).toBe('failed');
  expect(read()).not.toHaveProperty('impact');
  dispose();
});

test('discarding a draft ignores a late page', async () => {
  vi.mocked(previewFields).mockResolvedValueOnce(first).mockResolvedValueOnce(last);
  const { read, dispose } = setup();
  await vi.waitFor(() => expect(read().status).toBe('more'));
  const page = read();
  if (page.status !== 'more') throw new Error('Missing page');
  const pending = page.next();
  dispose();
  await pending;
  expect(read()).toEqual({ status: 'loading' });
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
  const html = renderToStaticMarkup(<ImpactList impact={first.impact} offset={0} settings={{ roles, revision: 3, state: 'protected' }} draft={draft} />);
  expect(html).toContain('Analysts');
  expect(html).toContain('Sample');
  expect(html).toContain(t('fieldImpact.hide'));
  expect(html).not.toContain('more');
});

function renderItems(items: Preview['impact']['items']) {
  const roles = [{ id: 7, name: 'Builders', users: 1, mode: 'none' as const }];
  const impact = { items, total: items.length };
  return renderToStaticMarkup(<ImpactList impact={impact} offset={0} settings={{ roles, revision: 3, state: 'protected' }} draft={draft} />);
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

test('losing only a restorable question shows one affected builder and a reduced role', () => {
  const question = { ...item, kind: 'question', title: 'Archived sample', count: 1 };
  const role = { ...item, kind: 'role', id: 7, title: 'Builders', count: 1 };
  const html = renderItems([question, role]);
  expect(html).toContain(question.title);
  expect(html).toContain(t('fieldImpact.hide'));
  expect(html).toContain(t('fieldImpact.reduced'));
  expect(html).not.toContain(t('fieldImpact.unchanged'));
  const rows = html.split('</li>').slice(0, -1);
  expect(rows).toHaveLength(2);
  for (const row of rows) expect(row).toContain(t('fieldImpact.people').replace('{count}', '1'));
});

test('a role with a gain is not marked unchanged or reduced', () => {
  const html = renderItems([{ ...item, kind: 'role', id: 7, effect: 'gain', count: 1 }]);
  expect(html).toContain(t('fieldImpact.gain'));
  expect(html).not.toContain(t('fieldImpact.unchanged'));
  expect(html).not.toContain(t('fieldImpact.reduced'));
});

test('a viewer without trash access retains a no-loss summary', () => {
  const html = renderItems([{ ...item, kind: 'role', id: 7, effect: 'keep', count: 1 }]);
  expect(html).toContain(t('fieldImpact.unchanged'));
  expect(html).not.toContain(t('fieldImpact.reduced'));
});

test('trash entry access does not count as viewing the deleted dashboard filters or placements', () => {
  const html = renderItems([
    { ...item, kind: 'filter', count: 0 },
    { ...item, kind: 'placement', count: 0 },
    { ...item, count: 1 },
  ]);
  const rows = html.split('</li>');
  const people = t('fieldImpact.people');
  expect(rows[0]).toContain(people.replace('{count}', '0'));
  expect(rows[1]).toContain(people.replace('{count}', '0'));
  expect(rows[2]).toContain(people.replace('{count}', '1'));
});

const previous: Role = { id: 7, name: 'Builders', mode: 'all', builder_only: false, users: 1 };

function renderRole(roles: Draft['roles'], role = previous, state: Settings['state'] = 'protected', offset = 0) {
  const summary = { ...item, id: role.id, role_id: role.id, kind: 'role', title: role.name, count: role.users };
  return renderToStaticMarkup(
    <ImpactList impact={{ items: [summary], total: offset + 1 }} offset={offset}
      settings={{ roles: [role], state, revision: 3 }} draft={{ revision: 3, roles }} />,
  );
}

test.each([0, 100])('page starting at %i clears both header rows and preserves the warning', (offset) => {
  const html = renderRole([], previous, 'protected', offset);
  const start = html.indexOf('<h2');
  const warning = html.indexOf(t('fieldImpact.warning'));
  const range = html.indexOf('<h3');
  expect(start).toBeGreaterThanOrEqual(0);
  expect(warning).toBeGreaterThan(start);
  expect(range).toBeGreaterThan(warning);
  expect(html.indexOf('<ol')).toBeGreaterThan(range);
  const title = html.slice(start, warning);
  const items = html.slice(range, html.indexOf('<ol'));
  const target = offset === 0 ? title : items;
  expect(target).toContain('tabindex="-1"');
  expect(target).toContain('max-phone:scroll-mt-16');
  expect(target).toContain('scroll-mt-28');
  expect(offset === 0 ? items : title).not.toContain('tabindex="-1"');
});

test('advancing to the final page focuses its named range immediately before the new items', () => {
  const impact = { items: [{ ...item, title: 'New entry' }, { ...item, id: 9 }], total: 4 };
  const html = renderToStaticMarkup(
    <ImpactList impact={impact} offset={2} settings={{ roles: [previous], state: 'protected', revision: 3 }} draft={draft} />,
  );
  const range = t('fieldImpact.range').replace('{start}', '3').replace('{end}', '4').replace('{total}', '4');
  const heading = html.slice(html.indexOf('<h3'), html.indexOf('<ol'));
  expect(heading).toContain('tabindex="-1"');
  expect(heading).toContain('>' + range + '</h3>');
  expect(html).toContain('</h3><ol');
  expect(html.indexOf('New entry')).toBeGreaterThan(html.indexOf(range));
  expect(html).toContain(t('fieldImpact.warning'));
  expect(html).toContain(t('fieldImpact.dependencies'));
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
