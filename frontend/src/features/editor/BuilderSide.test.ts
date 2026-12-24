import { expect, test } from 'vitest';

import { deskShapes } from './DeskShapes';
import { rowsOffered } from './SourceTabs';
import type { CardDraft } from './useCardDraft';

test('the shapes follow the form of the question, two or three of them', () => {
  expect(deskShapes('date_breakdown', 'line', null)).toEqual(['line', 'bar', 'table']);
  expect(deskShapes('category_breakdown', 'bar', null)).toEqual(['bar', 'pie', 'table']);
});

test('a number alone and rows as they are have one drawing, which needs no button', () => {
  expect(deskShapes('single_measure', 'kpi', null)).toEqual([]);
  expect(deskShapes('no_summary', 'table', null)).toEqual([]);
  // Drawn some other way, the way back is there.
  expect(deskShapes('single_measure', 'table', null)).toEqual(['kpi', 'table']);
});

test('a rare shape needs a result that fits it', () => {
  expect(deskShapes('two_breakdowns', 'table', null)).toEqual(['table', 'bar']);
  const result = { columns: ['city', 'status', 'n'], rows: [['a', 'b', 1]], truncated: false };
  expect(deskShapes('two_breakdowns', 'table', result)).toEqual(['table', 'pivot', 'bar']);
});

test('the shape the card has is always one of them', () => {
  expect(deskShapes('date_breakdown', 'gauge', null)).toEqual(['line', 'bar', 'table', 'gauge']);
});

test('the rows behind a mark stay reachable by name for a type with marks or a written query', () => {
  const draft = (chart_type: string, rows_sql: string, limited: boolean) => ({ builder: { limited }, form: { chart_type, rows_sql } }) as unknown as CardDraft;
  expect(rowsOffered(draft('bar', '', false))).toBe(true);
  expect(rowsOffered(draft('kpi', '', false))).toBe(false);
  expect(rowsOffered(draft('kpi', 'SELECT 1', false))).toBe(true);
  expect(rowsOffered(draft('bar', '', true))).toBe(false);
});
