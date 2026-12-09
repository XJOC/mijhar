import { describe, expect, it } from 'vitest';

import type { BuilderJoin } from '../../api/builder';
import { AUTO_PREVIEW_MAX_ROWS, autoPreview, shouldSendPreview } from './autoPreview';
import { bareDef } from './testDefs';
import { shopSchema } from './testSchema';

const join = (table: string): BuilderJoin => ({ table, kind: 'left', from: 'orders', column: 'a', ref_column: 'b' });

describe('autoPreview', () => {
  it('runs by itself for small tables', () => {
    expect(autoPreview(bareDef('customers'), shopSchema())).toEqual({ auto: true });
  });

  it('adds up the estimates of every table in the question', () => {
    const def = { ...bareDef('orders'), joins: [join('customers')] };
    expect(autoPreview(def, shopSchema())).toEqual({ auto: true });
    const big = { ...bareDef('orders'), joins: [join('order_items')] };
    expect(autoPreview(big, shopSchema())).toEqual({ auto: true });
  });

  it('stops above a million rows in total, not at it', () => {
    const schema = shopSchema();
    const orders = schema.tables.find((t) => t.name === 'orders');
    const customers = schema.tables.find((t) => t.name === 'customers');
    if (orders === undefined || customers === undefined) {
      throw new Error('fixture tables missing');
    }
    orders.approx_rows = AUTO_PREVIEW_MAX_ROWS - (customers.approx_rows ?? 0);
    const def = { ...bareDef('orders'), joins: [join('customers')] };
    expect(autoPreview(def, schema)).toEqual({ auto: true });
    orders.approx_rows += 1;
    expect(autoPreview(def, schema)).toEqual({ auto: false, reason: 'large' });
  });

  it('stops for a view, whose estimate is null', () => {
    expect(autoPreview(bareDef('daily_sales'), shopSchema())).toEqual({ auto: false, reason: 'view' });
    const def = { ...bareDef('orders'), joins: [join('daily_sales')] };
    expect(autoPreview(def, shopSchema())).toEqual({ auto: false, reason: 'view' });
  });

  it('stops for a table the schema no longer has', () => {
    expect(autoPreview(bareDef('gone'), shopSchema())).toEqual({ auto: false, reason: 'missing' });
  });
});

describe('shouldSendPreview', () => {
  it('skips a text that matches the last successful preview', () => {
    expect(shouldSendPreview('SELECT 1', 'SELECT 1')).toBe(false);
    expect(shouldSendPreview('SELECT 2', 'SELECT 1')).toBe(true);
    expect(shouldSendPreview('SELECT 1', null)).toBe(true);
  });
});
