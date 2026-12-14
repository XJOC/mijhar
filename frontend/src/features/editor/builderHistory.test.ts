import { expect, test } from 'vitest';

import { emptyDef } from '../builder/defOps';
import { initialHistory, record, travel } from './builderHistory';

test('undo and redo restore a whole definition and branch at the next edit', () => {
  const original = emptyDef();
  const next = { ...original, table: 'orders' };
  const back = travel(record(initialHistory, original), next, true);
  expect(back?.next).toBe(original);
  if (!back) throw new Error('no undo entry');
  expect(travel(back.state, original, false)?.next).toBe(next);
  expect(record(back.state, original).future).toEqual([]);
  let stack = initialHistory;
  for (let i = 0; i < 50; i++) stack = record(stack, { ...next, limit: i + 1 });
  expect(stack.past).toHaveLength(30);
  expect(stack.past[0]?.limit).toBe(21);
});
