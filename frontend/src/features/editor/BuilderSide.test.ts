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

test('a pie is offered for the parts of a whole, which averages are not', () => {
  expect(deskShapes('category_breakdown', 'bar', null, { parts: false })).toEqual(['bar', 'table']);
  // One that was drawn before stays on show.
  expect(deskShapes('category_breakdown', 'pie', null, { parts: false })).toEqual(['bar', 'pie', 'table']);
});

test('several sums are numbers when nothing splits them, and rows when something does', () => {
  expect(deskShapes('several_measures', 'kpi', null)).toEqual(['kpi', 'table']);
  expect(deskShapes('several_by_date', 'table', null)).toEqual([]);
  expect(deskShapes('several_by_category', 'table', null)).toEqual([]);
});

test('several sums over a split are drawn together only where one axis can hold them', () => {
  expect(deskShapes('several_by_date', 'table', null, { scaled: true })).toEqual(['table', 'line', 'bar']);
  expect(deskShapes('several_by_category', 'table', null, { scaled: true })).toEqual(['table', 'bar']);
  // Drawn that way already, the way back to the rows is there.
  expect(deskShapes('several_by_date', 'line', null)).toEqual(['table', 'line']);
});

test('two names are crossed or read as rows, and are crossed only in an answer that can be', () => {
  expect(deskShapes('two_breakdowns', 'table', null)).toEqual([]);
  const result = { columns: ['city', 'status', 'n'], rows: [['a', 'b', 1]], truncated: false };
  expect(deskShapes('two_breakdowns', 'table', result)).toEqual(['pivot', 'table']);
  // The buttons keep their places while the next answer is read.
  expect(deskShapes('two_breakdowns', 'pivot', null)).toEqual(['pivot', 'table']);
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
