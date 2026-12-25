import { expect, test } from 'vitest';

import type { QueryResult } from '../../api/types';
import { emptyDef, withTable } from '../builder/defOps';
import { inHand, standing, type InHand } from './standingAnswer';
import type { CardDraft } from './useCardDraft';
import { emptyWidget } from './widgetInput';

const rows: QueryResult = { columns: ['id'], rows: [[1]], truncated: false };
const sum: QueryResult = { columns: ['sum_total'], rows: [[7]], truncated: false };
const orders = withTable(emptyDef(), 'orders');
const table = { ...emptyWidget(1, orders), title: 'rows' };
const number = { ...emptyWidget(1, { ...orders, measures: [{ fn: 'count', as: 'sum_total' }] }), title: 'number', chart_type: 'kpi' as const };

interface Moment {
  form?: CardDraft['form'];
  result?: QueryResult;
  pending?: boolean;
  moved?: boolean;
  error?: Error;
}

/** What stands at each moment of an editor, one after the other. */
function stands(...moments: Moment[]): string[] {
  let last: InHand | null = null;
  return moments.map(({ form = table, result = null, pending = false, moved = false, error = null }) => {
    const draft = { form, preview: { result, pending, error } as CardDraft['preview'], sqlNewerThanRun: moved };
    last = inHand(last, draft);
    const { form: drawn, preview, old } = standing(draft, last);
    const shown = preview.pending ? 'loading' : preview.error ? 'failed' : (preview.result?.columns.join() ?? 'nothing');
    return `${old ? 'old ' : ''}${drawn.title} ${drawn.chart_type}: ${shown}`;
  });
}

test('an answer stands as it was drawn until the next one comes', () => {
  expect(stands(
    { pending: true },
    { result: rows },
    { form: number, result: rows, moved: true },
    { form: number, pending: true },
    { form: number, result: sum },
  )).toEqual(['rows table: loading', 'rows table: id', 'old rows table: id', 'old rows table: id', 'number kpi: sum_total']);
});

test('after a failure, or once it is cleared, no older answer comes back', () => {
  expect(stands({ result: rows }, { form: number, error: new Error('no') }, { form: number, pending: true }))
    .toEqual(['rows table: id', 'number kpi: failed', 'number kpi: loading']);
  expect(stands({ result: rows }, {}, { pending: true })).toEqual(['rows table: id', 'rows table: nothing', 'rows table: loading']);
  // Nor one of another database.
  expect(stands({ result: rows }, { form: { ...table, project_id: 2 }, pending: true })[1]).toBe('rows table: loading');
});

test('a drawing changed over the same question, or over SQL, shows on the rows in hand', () => {
  const bars = { ...table, title: 'bars', chart_type: 'bar' as const };
  expect(stands({ result: rows }, { form: bars, pending: true })[1]).toBe('old bars bar: id');
  const sql = { ...table, builder: null };
  expect(stands({ result: rows, form: sql }, { form: { ...bars, builder: null }, result: rows, moved: true })[1]).toBe('old bars bar: id');
  // A pivot needs two names to cross, which these rows do not have.
  expect(stands({ result: rows, form: sql }, { form: { ...sql, chart_type: 'pivot' }, result: rows, moved: true })[1]).toBe('old rows table: id');
});

test('a comparison of periods is never shown old', () => {
  const period = { from: 'a', to: 'b', time_zone: 'UTC', comparison: 'previous', coverage_start: '2024-01-01', coverage_end: '2024-02-01' } as const;
  const compared = { ...table, visual_config: { ...table.visual_config, period } };
  expect(stands({ form: compared, result: rows }, { form: compared, pending: true })[1]).toBe('rows table: loading');
});
