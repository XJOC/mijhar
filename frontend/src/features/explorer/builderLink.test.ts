import { expect, it } from 'vitest';

import { builderPath } from './builderLink';

it('names the project and the table', () => {
  expect(builderPath(3, 'orders')).toBe('/editor/new?project=3&table=orders');
});

it('encodes a table name that is not a plain word', () => {
  expect(builderPath(3, 'order items&x=1')).toBe('/editor/new?project=3&table=order%20items%26x%3D1');
  expect(builderPath(3, 'طلبات')).toBe('/editor/new?project=3&table=%D8%B7%D9%84%D8%A8%D8%A7%D8%AA');
});
