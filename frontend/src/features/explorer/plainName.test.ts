import { expect, it } from 'vitest';

import { displayName } from '../builder/labels';
import { plainName } from './plainName';

it('puts the original in brackets after a written name', () => {
  expect(plainName(displayName('الطلبات', 'orders'))).toBe('الطلبات (orders)');
});

it('is the original when there is no written name', () => {
  expect(plainName(displayName(null, 'orders'))).toBe('orders');
});
