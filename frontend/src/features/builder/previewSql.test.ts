import { describe, expect, it } from 'vitest';

import { previewText, valueSuggestionSql } from './previewSql';
import { bareDef, contractDef } from './testDefs';

describe('previewText', () => {
  it('adds LIMIT 100 to rows without a limit', () => {
    expect(previewText(bareDef())).toEqual({ sql: 'SELECT `orders`.*\nFROM `orders`\nLIMIT 100', capped: true });
  });

  it('lowers a larger limit to 100 but keeps a smaller one', () => {
    expect(previewText({ ...bareDef(), limit: 5000 })).toMatchObject({ capped: true });
    expect(previewText({ ...bareDef(), limit: 5000 }).sql.endsWith('LIMIT 100')).toBe(true);
    expect(previewText({ ...bareDef(), limit: 20 })).toEqual({
      sql: 'SELECT `orders`.*\nFROM `orders`\nLIMIT 20',
      capped: false,
    });
    expect(previewText({ ...bareDef(), limit: 100 }).capped).toBe(false);
  });

  it('leaves a summary alone', () => {
    const def = contractDef();
    expect(previewText(def)).toEqual({ sql: expect.not.stringContaining('LIMIT') as string, capped: false });
    expect(previewText({ ...def, limit: 5000 }).sql.endsWith('LIMIT 5000')).toBe(true);
  });

  it('does not change the definition', () => {
    const def = bareDef();
    previewText(def);
    expect(def.limit).toBeNull();
  });
});

describe('valueSuggestionSql', () => {
  it('lists the distinct non-null values of a column, 200 at most', () => {
    expect(valueSuggestionSql({ table: 'orders', name: 'status' })).toBe(
      'SELECT DISTINCT `orders`.`status` FROM `orders` WHERE `orders`.`status` IS NOT NULL ORDER BY 1 LIMIT 200',
    );
  });
});
