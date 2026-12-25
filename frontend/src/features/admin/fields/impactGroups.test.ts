import { expect, test } from 'vitest';

import type { ImpactItem } from './api';
import { groupImpact } from './impactGroups';

const item = (kind: string, id: number, title: string, more: Partial<ImpactItem> = {}): ImpactItem => ({ kind, id, title, role_id: 7, effect: 'hide', count: 4, ...more });

test('a board speaks for its filters and its cards, and a role gathers what it loses', () => {
  const { roles, channels } = groupImpact([
    item('filter', 3, 'Store'), item('placement', 9, 'Store'), item('placement', 10, 'Store'), item('dashboard', 3, 'Store'),
    item('question', 5, 'Orders'),
    item('role', 7, 'Sales'),
    item('role', 8, 'Viewers', { role_id: 8, effect: 'keep' }),
  ]);
  expect(roles.map(({ roleId, role, contents }) => [roleId, role?.title, contents.map(({ kind, title }) => `${kind} ${title}`)])).toEqual([
    [7, 'Sales', ['dashboard Store', 'question Orders']],
    [8, 'Viewers', []],
  ]);
  expect(channels).toEqual([]);
});

test('a part with another lot than its board is named on its own', () => {
  const { roles } = groupImpact([item('filter', 3, 'Store', { effect: 'keep' }), item('dashboard', 3, 'Store')]);
  expect(roles[0]?.contents.map(({ kind, effect }) => [kind, effect])).toEqual([['filter', 'keep'], ['dashboard', 'hide']]);
});

test('links and mail are one line for each kind and lot with their names, the assistant one for each role', () => {
  const all = { role_id: null, count: 1 };
  const { channels, roles } = groupImpact([
    item('link', 1, 'Store', { ...all, effect: 'revoke' }), item('link', 2, 'Store', { ...all, effect: 'revoke' }), item('link', 3, 'Year', { ...all, effect: 'revoke' }),
    item('alert', 1, 'Below target', { ...all, effect: 'stop' }), item('alert', 2, 'Late orders', { ...all, effect: 'keep' }),
    item('assistant', 7, '', { effect: 'revoke', count: 2 }), item('assistant', 8, '', { role_id: 8, effect: 'keep', count: 1 }),
  ]);
  expect(roles).toEqual([]);
  // Two links to one board are two, under its one name.
  expect(channels.map(({ kind, effect, role_id, count, names }) => [kind, effect, role_id, count, ...names])).toEqual([
    ['link', 'revoke', null, 3, 'Store', 'Year'], ['alert', 'stop', null, 1, 'Below target'], ['alert', 'keep', null, 1, 'Late orders'],
    ['assistant', 'revoke', 7, 2], ['assistant', 'keep', 8, 1],
  ]);
});
