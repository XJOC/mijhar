import { expect, test } from 'vitest';

import type { Alert } from '../../api/types';
import { cadenceWords, limitWords } from './alertText';

const BASE: Pick<Alert, 'op' | 'limit' | 'frequency' | 'hour'> = { op: 'gt', limit: '50', frequency: 'hourly', hour: null };

test('the condition is said as "فوق 50", "تحت 50" or "تظهر صفوف"', () => {
  expect(limitWords(BASE)).toBe('فوق 50');
  expect(limitWords({ ...BASE, op: 'lt', limit: '280000' })).toBe('تحت 280,000');
  expect(limitWords({ ...BASE, op: 'rows', limit: null })).toBe('تظهر صفوف');
});

test('the cadence is "كل ساعة" or the day and hour', () => {
  expect(cadenceWords(BASE)).toBe('كل ساعة');
  expect(cadenceWords({ ...BASE, frequency: 'daily', hour: 8 })).toBe('يومياً، 8:00 ص');
});
