import { expect, test } from 'vitest';

import { matrixScale } from './matrix';

test('the one highest cell takes the whole colour and the rest a share of it', () => {
  const { tint } = matrixScale([['100', '50'], [null, '0']]);
  expect(tint('100')).toBe(100);
  expect(tint('50')).toBe(21.5);
  expect(tint('0')).toBe(5);
  expect(tint(null)).toBe(0);
});

test('equal cells look equal, so nothing leads when the highest is shared', () => {
  const { tint } = matrixScale([['7', '7'], ['3', '7']]);
  expect(tint('7')).toBe(38);
  expect(tint('3')).toBeLessThan(38);
});

test('what is below zero has no colour, and a table of nothing above it has none', () => {
  const mixed = matrixScale([['-900', '10']]);
  expect(mixed.tint('-900')).toBe(0);
  expect(mixed.tint('10')).toBe(100);
  const low = matrixScale([['-900', '0']]);
  expect(low.tint('0')).toBe(0);
  expect(matrixScale([[null]]).tint(null)).toBe(0);
});

test('figures are whole where the largest is in the thousands, below zero too, and exact where it is not', () => {
  const { write } = matrixScale([['312507.92', '784.40'], ['-15000.75', '2.50']]);
  expect(write('312507.92')).toBe('312,508');
  expect(write('784.40')).toBe('784');
  expect(write('-15000.75')).toBe('−15,001');
  expect(write('2.50')).toBe('2.50');
  expect(matrixScale([['-15000.75']]).write('-15000.75')).toBe('−15,001');
  expect(matrixScale([['12.40', '3.1']]).write('12.40')).toBe('12.40');
});

test("an average's cells are written with two digits, every one alike", () => {
  const { write } = matrixScale([['405.265000', '264.657619'], ['98.500000', null]]);
  expect(['405.265000', '264.657619', '98.500000'].map(write)).toEqual(['405.27', '264.66', '98.50']);
});

test('a sum past what a double holds keeps its digits when it is whole', () => {
  expect(matrixScale([['18446744073709551615']]).write('18446744073709551615')).toBe('18,446,744,073,709,551,615');
});
