import { autocompletion, CompletionContext } from '@codemirror/autocomplete';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it, vi } from 'vitest';

import type { Schema } from '../../api/types';
import { schemaNamespace, variableCompletion } from './completion';
import { sqlEditorExtensions } from './sqlEditorSetup';

vi.mock(import('@codemirror/autocomplete'), async (original) => {
  const actual = await original();
  return { ...actual, autocompletion: vi.fn(actual.autocompletion) };
});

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

function table(name: string, ...columns: string[]): Schema['tables'][number] {
  return {
    name,
    columns: columns.map((column) => ({ name: column, type: 'int', primary_key: false })),
    approx_rows: null,
    relations: [],
  };
}

function editorSuggestions(schema: () => Schema | undefined) {
  const extensions = sqlEditorExtensions('sql', { schema, filterNames: () => [], run: () => {} });
  // The schema source follows the filter and SQL keyword sources.
  const source = vi.mocked(autocompletion).mock.lastCall?.[0]?.override?.at(-1);
  if (!source) throw new Error('Missing editor completion source');
  let state = EditorState.create({ extensions });

  return async (doc: string) => {
    state = state.update({ changes: { from: 0, to: state.doc.length, insert: doc } }).state;
    // An editor parses for 20ms and goes on in the background, so on a busy machine the text may not be parsed yet.
    expect(ensureSyntaxTree(state, doc.length, 5000)).not.toBeNull();
    state = state.update({}).state;
    const result = await source(new CompletionContext(state, doc.length, true));
    return result?.options.map((option) => option.label) ?? [];
  };
}

it('drops earlier quoted and similar suggestions when the same editor loses access', async () => {
  const allowed = table('orders', 'customer_id', 'مدينة');
  const independent = table('orders_archive', 'archive_id');
  let current: Schema | undefined = {
    tables: [
      table('orders', 'customer_id', 'مدينة', 'مدينة قديمة', 'customer_id_old', 'odd`col'),
      table('Orders', 'legacy_id'),
      table('customers', 'id'),
      table('odd`name', 'odd`col'),
    ],
  };
  const suggest = editorSuggestions(() => current);
  expect(await suggest('SELECT * FROM ')).toEqual(['orders', 'Orders', 'customers', 'odd`name']);
  expect(await suggest('SELECT `orders`.')).toEqual([
    'customer_id', 'مدينة', 'مدينة قديمة', 'customer_id_old', 'odd`col',
  ]);
  expect(await suggest('SELECT customers.')).toEqual(['id']);
  expect(await suggest('SELECT Orders.')).toEqual(['legacy_id']);

  current = { tables: [allowed] };
  expect(await suggest('SELECT * FROM ')).toEqual(['orders']);
  expect(await suggest('SELECT `orders`.')).toEqual(['customer_id', 'مدينة']);
  expect(await suggest('SELECT customers.')).toEqual([]);
  expect(await suggest('SELECT Orders.')).toEqual([]);

  current = undefined;
  expect(await suggest('SELECT * FROM ')).toEqual([]);
  current = { tables: [independent] };
  expect(await suggest('SELECT * FROM ')).toEqual(['orders_archive']);
  expect(await suggest('SELECT orders.')).toEqual([]);
  expect(await suggest('SELECT orders_archive.')).toEqual(['archive_id']);
});
