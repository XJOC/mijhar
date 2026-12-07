import { describe, expect, it } from 'vitest';

import type { Schema } from '../../api/types';
import { schemaNamespace, variableCompletion } from './completion';

const names = ['city', 'category', 'from'];

describe('variableCompletion', () => {
  it('offers every name right after {{', () => {
    expect(variableCompletion('WHERE city = {{', names)).toEqual({ from: 15, names });
  });

  it('offers the names that start with what was typed', () => {
    expect(variableCompletion('WHERE city = {{ci', names)).toEqual({ from: 15, names: ['city'] });
    expect(variableCompletion('WHERE city = {{c', names)?.names).toEqual(['city', 'category']);
  });

  it('allows spaces after {{, as the template does', () => {
    expect(variableCompletion('x = {{  fr', names)).toEqual({ from: 8, names: ['from'] });
  });

  it('offers nothing outside an open {{', () => {
    expect(variableCompletion('SELECT ci', names)).toBeNull();
    expect(variableCompletion('x = {{city}} AND y', names)).toBeNull();
    expect(variableCompletion('x = { ci', names)).toBeNull();
    expect(variableCompletion('', names)).toBeNull();
  });

  it('returns an empty list when no name matches', () => {
    expect(variableCompletion('{{zz', names)).toEqual({ from: 2, names: [] });
  });
});

describe('schemaNamespace', () => {
  it('maps each table to its columns, with the type as a hint', () => {
    const schema: Schema = {
      tables: [
        {
          name: 'orders',
          approx_rows: 100,
          columns: [
            { name: 'id', type: 'int', primary_key: true },
            { name: 'note', type: 'varchar', primary_key: false },
          ],
          relations: [],
        },
        { name: 'مدن', approx_rows: null, columns: [{ name: 'name', type: 'text', primary_key: false }], relations: [] },
      ],
    };
    expect(schemaNamespace(schema)).toEqual({
      orders: [
        { label: 'id', type: 'property', detail: 'int' },
        { label: 'note', type: 'property', detail: 'varchar' },
      ],
      مدن: [{ label: 'name', type: 'property', detail: 'text' }],
    });
  });

  it('gives no tables for an empty database', () => {
    expect(schemaNamespace({ tables: [] })).toEqual({});
  });
});
