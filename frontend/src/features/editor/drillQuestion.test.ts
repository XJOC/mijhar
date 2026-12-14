import { expect, test } from 'vitest';

import { contractDef } from '../builder/testDefs';
import { shopSchema } from '../builder/testSchema';
import { drillQuestion } from './drillQuestion';

test('a monthly point keeps the filters and joins and includes the last day of February', () => {
  const def = contractDef();
  const detail = drillQuestion(def, shopSchema(), 'month', '2024-02-01');
  expect(detail?.conditions.slice(0, -1)).toEqual(def.conditions);
  expect(detail?.conditions.at(-1)).toMatchObject({ op: 'between', values: ['2024-02-01', '2024-02-29'] });
  expect(detail?.joins).toEqual(def.joins);
  expect(detail?.measures).toEqual([]);
  expect(detail?.sort).toEqual([]);
  expect(def.measures.length).toBeGreaterThan(0);
  expect(drillQuestion(def, shopSchema(), 'other', '2024-02-01')).toBeNull();
  expect(drillQuestion(def, shopSchema(), 'month', 'invalid')).toBeNull();
});
