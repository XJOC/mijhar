import { describe, expect, it } from 'vitest';

import { suggestionKey, valuesOf } from './useValueSuggestions';

describe('valuesOf', () => {
  it('takes the first column as text, and leaves out null and values the contract refuses', () => {
    const result = { columns: ['status'], truncated: false, rows: [['paid'], [null], [7], ['a\\b'], ['x}}y'], ["it's"]] };
    expect(valuesOf(result)).toEqual(['paid', '7', "it's"]);
  });
});

describe('suggestionKey', () => {
  it('tells projects and columns apart', () => {
    const column = { table: 'orders', name: 'status' };
    expect(suggestionKey(1, column)).not.toBe(suggestionKey(2, column));
    expect(suggestionKey(1, column)).not.toBe(suggestionKey(1, { table: 'orders', name: 'channel' }));
  });
});
