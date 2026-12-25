import { expect, test } from 'vitest';

import { keptColumn } from './MeasurePanels';

test('a sum changed to an average stays on its column, unless the function cannot read it', () => {
  const id = { table: 'orders', name: 'id' };
  const total = { table: 'orders', name: 'total' };
  expect(keptColumn([id, total], total)).toEqual(total);
  expect(keptColumn([id], total)).toEqual(id);
  expect(keptColumn([id, total], undefined)).toEqual(id);
  expect(keptColumn([], total)).toEqual(total);
});
