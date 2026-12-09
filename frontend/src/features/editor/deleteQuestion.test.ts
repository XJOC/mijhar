import { expect, test } from 'vitest';

import { deleteQuestion } from './deleteQuestion';

const counts = (count: number) => ({ count, met: 0, failed: 0 });

test('a card with no alerts, or whose alerts the viewer is not told of, asks the plain question', () => {
  expect(deleteQuestion(undefined)).toBe('حذف البطاقة نهائياً؟');
  expect(deleteQuestion(counts(0))).toBe('حذف البطاقة نهائياً؟');
});

test('a card with alerts says how many go with it, in the plural the number takes', () => {
  expect(deleteQuestion(counts(1))).toBe('حذف البطاقة نهائياً؟ يحذف أيضاً تنبيهاً واحداً عليها.');
  expect(deleteQuestion(counts(2))).toBe('حذف البطاقة نهائياً؟ يحذف أيضاً تنبيهين عليها.');
  expect(deleteQuestion(counts(5))).toBe('حذف البطاقة نهائياً؟ يحذف أيضاً 5 تنبيهات عليها.');
  expect(deleteQuestion(counts(12))).toBe('حذف البطاقة نهائياً؟ يحذف أيضاً 12 تنبيهاً عليها.');
});
