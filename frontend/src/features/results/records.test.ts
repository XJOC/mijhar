import { describe, expect, it } from 'vitest';

import { resultToRecords } from './records';

describe('resultToRecords', () => {
  it('writes an object for each row, named by the columns', () => {
    const text = resultToRecords({ columns: ['المدينة', 'total'], rows: [['جدة', '47.10'], [null, 2]], truncated: false });
    expect(JSON.parse(text)).toEqual([{ المدينة: 'جدة', total: '47.10' }, { المدينة: null, total: 2 }]);
    expect(text).toBe('[\n{"المدينة":"جدة","total":"47.10"},\n{"المدينة":null,"total":2}\n]\n');
  });

  it('keeps the order of the query, for names that are numbers too', () => {
    expect(resultToRecords({ columns: ['city', '2024', '2023'], rows: [['x', 1, 2]], truncated: false })).toContain('{"city":"x","2024":1,"2023":2}');
  });

  it('gives columns of the same name keys of their own', () => {
    const text = resultToRecords({ columns: ['id', 'id', 'id_2', 'id'], rows: [[1, 2, 3, 4]], truncated: false });
    expect(JSON.parse(text)).toEqual([{ id: 1, id_3: 2, id_2: 3, id_4: 4 }]);
  });

  it('is an empty list for no rows', () => {
    expect(resultToRecords({ columns: ['a'], rows: [], truncated: false })).toBe('[]\n');
  });
});
