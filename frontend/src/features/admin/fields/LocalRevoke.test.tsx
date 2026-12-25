import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, test, vi } from 'vitest';

import { t } from '../../../i18n';
import { readCatalog, readSettings, revokeFields, type Settings } from './api';
import { LocalRevoke, loadGrant, removalPlan } from './LocalRevoke';
import { SuspendSource } from './SuspendSource';
import { Tick } from './Tick';

vi.mock('./api', () => ({
  readSettings: vi.fn(),
  readCatalog: vi.fn(),
  revokeFields: vi.fn(),
  suspendFields: vi.fn(),
}));

const role = { id: 3, name: 'Sample role', users: 2, mode: 'selected' as const };
const settings: Settings = { state: 'protected', revision: 12, roles: [role] };
const tables = [{ name: 'orders', columns: ['city', 'amount'] }, { name: 'other', columns: ['amount'] }];
const props = { projectId: 5, settings, onSaved: vi.fn() };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readCatalog).mockRejectedValue(new Error('offline'));
});

test.each(['legacy', 'protected', 'suspended'] as const)('closed local actions for %s', (state) => {
  const input = { ...props, settings: { ...settings, state } };
  const html = renderToStaticMarkup(<><LocalRevoke {...input} role={role} /><SuspendSource {...input} /></>);
  expect(html.includes(t('fieldRevoke.open'))).toBe(state !== 'legacy');
  expect(html.includes(t('fieldRevoke.suspend'))).toBe(state === 'protected');
  expect(html).not.toContain(role.name);
  expect(readSettings).not.toHaveBeenCalled();
});

test('a role that sees nothing has nothing to take away', () => {
  expect(renderToStaticMarkup(<LocalRevoke {...props} role={{ ...role, mode: 'none' }} />)).toBe('');
});

test('keyboard focus clears both phone header layouts across each local disclosure', () => {
  for (const view of [<LocalRevoke {...props} role={role} />, <SuspendSource {...props} />]) {
    const html = renderToStaticMarkup(view);
    const container = html.slice(0, html.indexOf('<button'));
    expect(container).toContain('max-phone:[&amp;_:focus-visible]:scroll-mt-16');
    expect(container).toContain('max-[320px]:[&amp;_:focus-visible]:scroll-mt-28');
    expect(container).toContain('max-phone:[&amp;_:focus-visible]:scroll-mb-2');
  }
});

test.each(['protected', 'suspended'] as const)('remove only the saved field without a catalog while %s', async (state) => {
  const source = { ...settings, state };
  vi.mocked(readSettings).mockResolvedValue({ ...source, roles: [{ ...role, tables }] });
  const grant = await loadGrant(5, source, role);
  expect(readSettings).toHaveBeenCalledWith(5, 3);
  const plan = removalPlan(grant, new Set([1]));
  expect(plan.remaining).toBe(2);
  await plan.save?.();
  expect(revokeFields).toHaveBeenCalledWith(5, 12, 3, [{ name: 'orders', columns: ['amount'] }]);
  expect(readCatalog).not.toHaveBeenCalled();
});

test('the last column removes the grant and empty selection cannot submit', async () => {
  vi.mocked(readSettings).mockResolvedValue({ ...settings, roles: [{ ...role, tables }] });
  const grant = await loadGrant(5, settings, role);
  expect(removalPlan(grant, new Set()).save).toBeUndefined();
  const plan = removalPlan(grant, new Set([0, 1, 2]));
  expect(plan.remaining).toBe(0);
  await plan.save?.();
  expect(revokeFields).toHaveBeenCalledWith(5, 12, 3, 'all');
});

test('a tick that takes something away is red and strikes its words, and one that agrees is neither', () => {
  const draw = (removes: boolean, checked: boolean) => renderToStaticMarkup(<Tick removes={removes} checked={checked} onChange={vi.fn()}>city</Tick>);
  expect(draw(true, true)).toContain('accent-down');
  expect(draw(true, true)).toContain('line-through');
  expect(draw(true, false)).not.toContain('line-through');
  expect(draw(false, true)).not.toMatch(/accent-down|line-through/);
});

test('failed or stale reads require another lookup and never revoke', async () => {
  vi.mocked(readSettings).mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ ...settings, revision: 13, roles: [{ ...role, tables }] });
  await expect(loadGrant(5, settings, role)).rejects.toThrow();
  await expect(loadGrant(5, settings, role)).rejects.toThrow();
  expect(revokeFields).not.toHaveBeenCalled();
});
