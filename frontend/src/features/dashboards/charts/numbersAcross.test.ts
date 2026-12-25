import { expect, test } from 'vitest';

import { numbersAcross } from './numbersAcross';

const at = (count: number, rows: number) => Object.values(numbersAcross(count, rows));

test('a card one row tall reads its numbers across, in even lines where they do not all fit', () => {
  expect(at(2, 1)).toEqual([2, 2, 2, 2]);
  expect(at(3, 1)).toEqual([2, 3, 3, 3]);
  expect(at(4, 1)).toEqual([2, 2, 4, 4]);
  expect(at(5, 1)).toEqual([2, 3, 3, 5]);
});

test('a taller card reads them down, and takes another column when they are many', () => {
  expect(at(4, 2)).toEqual([1, 1, 1, 1]);
  expect(at(5, 2)).toEqual([2, 2, 2, 2]);
  expect(at(6, 3)).toEqual([1, 1, 1, 1]);
});
