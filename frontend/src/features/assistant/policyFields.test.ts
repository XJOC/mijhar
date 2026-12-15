import { expect, it } from 'vitest';

import type { SchemaColumn, SchemaTable } from '../../api/types';
import type { Mapping } from './api';
import { canShare, labelIssue, suggestedOperation, validIdentifier } from './policyFields';

const amount = { name: 'amount', type: 'decimal', primary_key: false };
const date = { name: 'sold_at', type: 'datetime', primary_key: false };
const table: SchemaTable = {
  name: 'sales', columns: [amount, date], approx_rows: null,
  relations: [{ column: 'owner', ref_table: 'users', ref_column: 'id' }],
};
const sum: Mapping = { column: 'amount', operation: 'sum', label: 'Sales' };
const month: Mapping = { column: 'sold_at', operation: 'month', label: 'Month' };

it('suggests a summary on explicit selection without grouping by raw values', () => {
  expect(suggestedOperation(table, amount)).toBe('sum');
  expect(suggestedOperation(table, date)).toBe('month');
  expect(suggestedOperation(table, { ...amount, type: 'double precision' })).toBe('sum');
  for (const type of ['timestamp with time zone', 'timestamp without time zone']) {
    expect(suggestedOperation(table, { ...date, type })).toBe('month');
  }
  const identifiers: SchemaColumn[] = [
    { ...amount, name: 'number', primary_key: true }, { ...amount, name: 'account_id' },
    { ...amount, name: 'owner' }, { ...amount, name: 'email', type: 'varchar' }, { ...amount, type: 'json' },
  ];
  for (const column of identifiers) expect(suggestedOperation(table, column)).toBe('count');
});

it('checks physical names in UTF-8 bytes before approving a table or column', () => {
  expect(validIdentifier('مبيعات 2026')).toBe(true);
  expect(validIdentifier('س'.repeat(31) + '_')).toBe(true);
  for (const name of ['س'.repeat(32), 'a'.repeat(64), ' total', 'total ', 'service-fee', 'orders.total', '']) {
    expect(canShare({ ...table, name }, [sum])).toBe(false);
    expect(canShare({ ...table, columns: [{ ...amount, name }] }, [{ ...sum, column: name }])).toBe(false);
  }
});

it('requires a metric, existing columns and distinct, valid sharing names', () => {
  expect(canShare(table, [sum, month])).toBe(true);
  for (const fields of [[], [month], [sum, { ...month, label: 'SALES' }], [{ ...sum, column: 'gone' }],
    [{ ...sum, label: '' }], [{ ...sum, label: '  ' }], [{ ...sum, label: 'a'.repeat(49) }]]) {
    expect(canShare(table, fields)).toBe(false);
  }
  expect(labelIssue([sum, { ...month, label: 'SALES' }], sum.label)).toBe('assistant.duplicate');
});

it('keeps several measures per column up to the policy limit', () => {
  const fields = Array.from({ length: 24 }, (_, i) => ({ ...sum, label: 'Total ' + String(i) }));
  expect(canShare(table, [sum, { ...sum, operation: 'average', label: 'Mean' }])).toBe(true);
  expect(canShare(table, fields)).toBe(true);
  expect(canShare(table, [...fields, month])).toBe(false);
});
