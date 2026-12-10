import { expect, test } from 'vitest';

import type { LogGroup } from '../../../api/queryLog';
import { nextSort, splitGroups } from './cardsOrder';
import { GROUP } from './testGroup';

const groups: LogGroup[] = [
  { ...GROUP, key: 'w1', state: 'failing', runs: 5, avg_ok_ms: null },
  { ...GROUP, key: 'w2', runs: 90, avg_ok_ms: 100 },
  { ...GROUP, key: 'w3', runs: 40, avg_ok_ms: 700 },
  { ...GROUP, key: 'w4', runs: 99, matches_status: false },
];
const keys = (list: readonly LogGroup[]) => list.map((group) => group.key);

test('cards that need attention lead, and the status filter hides the rest it does not keep', () => {
  const { attention, others } = splitGroups(groups, null);
  expect(keys(attention)).toEqual(['w1']);
  expect(keys(others)).toEqual(['w2', 'w3']);
});

test('a sort orders each group on its own, a card with no timing last when longest leads', () => {
  expect(keys(splitGroups(groups, { by: 'duration', ascending: false }).others)).toEqual(['w3', 'w2']);
  expect(keys(splitGroups(groups, { by: 'runs', ascending: true }).others)).toEqual(['w3', 'w2']);
});

test('a header goes down, up, then back', () => {
  expect(nextSort(null, 'runs')).toEqual({ by: 'runs', ascending: false });
  expect(nextSort({ by: 'runs', ascending: false }, 'runs')).toEqual({ by: 'runs', ascending: true });
  expect(nextSort({ by: 'runs', ascending: true }, 'runs')).toBeNull();
  expect(nextSort({ by: 'runs', ascending: true }, 'duration')).toEqual({ by: 'duration', ascending: false });
});
