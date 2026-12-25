import { expect, test } from 'vitest';

import type { BuilderDef, BuilderMeasure } from '../../api/builder';
import type { ChartType, VisualConfig } from '../../api/types';
import { emptyDef, withTable } from '../builder/defOps';
import { heldDrawing } from './heldDrawing';
import { emptyWidget, withType, type WidgetForm } from './widgetInput';

const total = { table: 'orders', name: 'total' };
const sum: BuilderMeasure = { fn: 'sum', column: total, as: 'sum_total' };
const avg: BuilderMeasure = { fn: 'avg', column: total, as: 'avg_total' };
const month = { column: { table: 'orders', name: 'created_at' }, bucket: 'month', as: 'month' } as const;
const channel = { column: { table: 'orders', name: 'channel' }, bucket: null, as: 'channel' };

function asked(measures: BuilderMeasure[], breakdowns: BuilderDef['breakdowns'] = [month]): BuilderDef {
  return { ...withTable(emptyDef(), 'orders'), measures, breakdowns };
}

/** The drawing as a person picks it over a question. */
function drawn(type: ChartType, def: BuilderDef, more: Partial<VisualConfig> = {}): WidgetForm {
  const form = withType(emptyWidget(1, def), type, true);
  return { ...form, visual_config: { ...form.visual_config, ...more } };
}

const money = ['sum_total', 'avg_total'];

test('a picked drawing starts on the question own columns', () => {
  expect(drawn('bar', asked([sum, avg])).visual_config).toMatchObject({ x: 'month', y: ['sum_total', 'avg_total'] });
  expect(drawn('combo', asked([sum, avg])).visual_config).toMatchObject({ y: ['sum_total', 'avg_total'], lines: ['avg_total'] });
  expect(drawn('pie', asked([sum, avg], [channel])).visual_config).toMatchObject({ x: 'channel', y: ['sum_total'] });
});

test('a change that brings no column and takes none leaves the pick as it is', () => {
  const before = asked([sum]);
  const bars = drawn('bar', before);
  expect(heldDrawing(bars, before, { ...before, limit: 5 }, money)).toEqual(bars.visual_config);
  const rows = withTable(emptyDef(), 'orders');
  const chosen = { ...drawn('bar', rows), visual_config: { x: 'city', y: ['total'], money: [] } };
  expect(heldDrawing(chosen, rows, { ...rows, limit: 5 }, [])).toEqual(chosen.visual_config);
});

test('a pick that would leave out a new calculation or a new split goes back to the question', () => {
  const before = asked([sum]);
  for (const type of ['bar', 'line', 'pie', 'gauge'] as const) {
    expect(heldDrawing(drawn(type, before), before, asked([sum, avg]), money)).toBeNull();
    expect(heldDrawing(drawn(type, before), before, asked([sum], [month, channel]), money)).toBeNull();
  }
  // One number says nothing of what now splits it.
  expect(heldDrawing(drawn('kpi', asked([sum], [])), asked([sum], []), before, money)).toBeNull();
});

test('rows, numbers and columns with a line take a new calculation in, with its unit', () => {
  const before = asked([sum]);
  const after = asked([sum, avg]);
  expect(heldDrawing(drawn('table', before, { money: ['sum_total'] }), before, after, money)?.money).toEqual(money);
  const number = drawn('kpi', asked([sum], []), { y: ['sum_total'], money: ['sum_total'] });
  expect(heldDrawing(number, asked([sum], []), asked([sum, avg], []), money)).toMatchObject({ y: money, money });
  expect(heldDrawing(drawn('combo', before, { y: ['sum_total'], lines: [] }), before, after, money)).toMatchObject({ y: money, lines: ['avg_total'] });
  // A unit somebody took off stays off.
  expect(heldDrawing(drawn('table', before, { money: [] }), before, { ...before, limit: 5 }, money)?.money).toEqual([]);
});

test('a renamed column is followed, one that went is dropped, and a drawing with nothing left goes back', () => {
  const both = asked([sum, avg]);
  const bars = drawn('bar', both, { money });
  expect(heldDrawing(bars, both, asked([{ ...sum, as: 'sales' }, avg], [{ ...month, as: 'when' }]), money)).toMatchObject({ x: 'when', y: ['sales', 'avg_total'], money: ['sales', 'avg_total'] });
  expect(heldDrawing(bars, both, asked([avg]), money)).toMatchObject({ x: 'month', y: ['avg_total'], money: ['avg_total'] });
  expect(heldDrawing(bars, both, asked([sum, avg], []), money)).toBeNull();
  expect(heldDrawing(drawn('bar', asked([sum])), asked([sum]), asked([]), money)).toBeNull();
});

test('a question that becomes rows, or stops being rows, is another question', () => {
  const rows = withTable(emptyDef(), 'orders');
  expect(heldDrawing(drawn('table', rows), rows, asked([sum], []), money)).toBeNull();
  expect(heldDrawing(drawn('table', asked([sum])), asked([sum]), rows, money)).toBeNull();
});
