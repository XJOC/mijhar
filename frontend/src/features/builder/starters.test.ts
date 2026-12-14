import { expect, test } from 'vitest';

import { findMissing } from './missing';
import { starters } from './starters';
import { shopSchema } from './testSchema';
import { validateBuilderDef } from './validate';

test('the catalog supplies valid questions, including the actual key of a related table', () => {
  const schema = shopSchema();
  const examples = starters(schema);
  expect(examples.find((item) => item.sum)?.field).toBe('total');
  expect(examples.some((item) => item.def.joins[0]?.column === 'customer_id')).toBe(true);
  for (const { def } of examples) {
    expect(findMissing(def, schema, [])).toEqual([]);
    expect(validateBuilderDef(def)).toEqual([]);
  }
  expect(starters({ tables: [] })).toEqual([]);
});
