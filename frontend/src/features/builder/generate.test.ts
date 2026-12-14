import { describe, expect, it } from 'vitest';

import { generateSql, type SqlSource } from './generate';
import { bareDef, contractDef } from './testDefs';

import { validateBuilderDef } from './validate';

it('rejects duplicate or unwanted additional keys before the preview', () => {
  const def = contractDef();
  const join = def.joins[0];
  if (join === undefined) throw new Error('missing fixture');
  join.and = [{ column: join.column, ref_column: join.ref_column }];
  expect(validateBuilderDef(def)).toContainEqual({ path: 'joins[0].and[0]', rule: 'duplicate' });
  join.and = [{ column: 'shop', ref_column: 'bad`name' }];
  expect(validateBuilderDef(def)).toContainEqual({ path: 'joins[0].and[0].ref_column', rule: 'forbidden_text' });
});

it('generates two keys on the same joined table', () => {
  const def = bareDef();
  def.joins.push({
    table: 'customers', kind: 'left', from: 'orders',
    column: 'customer_id', ref_column: 'id',
    and: [{ column: 'shop', ref_column: 'store' }],
  });
  expect(validateBuilderDef(def)).toEqual([]);
  expect(generateSql(def).sql).toBe('SELECT `orders`.*\nFROM `orders`\nLEFT JOIN `customers` ON `customers`.`id` = `orders`.`customer_id` AND `customers`.`store` = `orders`.`shop`');
});

function sources(sql: ReturnType<typeof generateSql>): (SqlSource | null)[] {
  return sql.lines.map((line) => line.source);
}

describe('generateSql source map', () => {
  it('has one entry per line of the text', () => {
    const generated = generateSql(contractDef());
    expect(generated.lines.map((line) => line.text).join('\n')).toBe(generated.sql);
    expect(generated.lines.every((line) => !line.text.includes('\n'))).toBe(true);
  });

  it('says which choice wrote each line of the contract example', () => {
    expect(sources(generateSql(contractDef()))).toEqual([
      { kind: 'breakdown', index: 0 },
      { kind: 'measure', index: 0 },
      { kind: 'measure', index: 1 },
      { kind: 'table' },
      { kind: 'join', index: 0 },
      { kind: 'condition', index: 0 },
      { kind: 'condition', index: 1 },
      { kind: 'condition', index: 1 },
      { kind: 'condition', index: 2 },
      { kind: 'breakdown', index: 0 },
      { kind: 'sort', index: 0 },
    ]);
  });

  it('leaves WHERE 1 = 1 without a source', () => {
    const def = { ...bareDef(), conditions: [{ column: { table: 'orders', name: 'a' }, op: 'filter' as const, filter: 'f' }] };
    const generated = generateSql(def);
    expect(generated.lines[2]).toEqual({ text: 'WHERE 1 = 1', source: null });
    expect(generated.lines[3]?.source).toEqual({ kind: 'condition', index: 0 });
  });

  it('maps the limit and the row columns', () => {
    const def = { ...bareDef(), columns: [{ table: 'orders', name: 'id' }], limit: 5 };
    expect(sources(generateSql(def))).toEqual([{ kind: 'column', index: 0 }, { kind: 'table' }, { kind: 'limit' }]);
  });

  it('maps every line of a multi-line list to its own choice', () => {
    const def = {
      ...bareDef(),
      breakdowns: [
        { column: { table: 'orders', name: 'a' }, bucket: null, as: 'a' },
        { column: { table: 'orders', name: 'b' }, bucket: null, as: 'b' },
      ],
    };
    const generated = generateSql(def);
    expect(generated.sql).toBe(
      'SELECT `orders`.`a` AS `a`,\n       `orders`.`b` AS `b`\nFROM `orders`\nGROUP BY `orders`.`a`,\n         `orders`.`b`',
    );
    expect(sources(generated)).toEqual([
      { kind: 'breakdown', index: 0 },
      { kind: 'breakdown', index: 1 },
      { kind: 'table' },
      { kind: 'breakdown', index: 0 },
      { kind: 'breakdown', index: 1 },
    ]);
  });
});

describe('generateSql is a pure function of the definition', () => {
  it('gives the same text twice and leaves the definition alone', () => {
    const def = contractDef();
    const before = JSON.stringify(def);
    expect(generateSql(def).sql).toBe(generateSql(def).sql);
    expect(JSON.stringify(def)).toBe(before);
  });
});
