import { describe, expect, it } from 'vitest';

import { newLines } from './linkedSqlMarks';

describe('newLines', () => {
  it('finds the lines whose text was not there before', () => {
    const before = ['SELECT `a`.*', 'FROM `a`'];
    const after = ['SELECT `a`.*', 'FROM `a`', 'WHERE `a`.`x` = 1'];
    expect(newLines(before, after)).toEqual([2]);
  });

  it('does not wash the lines that only moved down', () => {
    const before = ['SELECT 1', 'FROM `a`', 'LIMIT 5'];
    const after = ['SELECT 1', 'FROM `a`', 'LEFT JOIN `b` ON 1', 'LIMIT 5'];
    expect(newLines(before, after)).toEqual([2]);
  });

  it('counts repeated lines, so a second copy is new', () => {
    expect(newLines(['  AND x'], ['  AND x', '  AND x'])).toEqual([1]);
  });

  it('washes every line against an empty before', () => {
    expect(newLines([], ['a', 'b'])).toEqual([0, 1]);
  });
});
