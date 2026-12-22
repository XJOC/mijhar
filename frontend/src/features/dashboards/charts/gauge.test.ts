import { expect, test } from 'vitest';

import type { Cell, QueryResult, VisualConfig } from '../../../api/types';
import { arcPath, arcPoint, computeGauge, gaugeGeometry, type Gauge } from './gauge';

function result(columns: string[], rows: Cell[][]): QueryResult {
  return { columns, rows, truncated: false };
}

const visual: VisualConfig = { x: null, y: ['score'], money: [], range: { min: '0', max: '100', cuts: ['60', '80'] } };

function gauge(value: Cell, config: VisualConfig = visual): Gauge {
  const computed = computeGauge(result(['score'], [[value]]), config);
  if (!computed.ok) {
    throw new Error(`expected a gauge, got ${computed.problem.kind}`);
  }
  return computed.gauge;
}

test('the first row picks one of three bands, and the arc fills to its place on the range', () => {
  const good = gauge(84);
  expect(good.band).toBe(2);
  expect(good.fraction).toBeCloseTo(0.84);
  expect(good.beyond).toBeNull();
  expect(gauge(70).band).toBe(1);
  expect(gauge(30).band).toBe(0);
});

test('a value on a boundary belongs to the band that starts there', () => {
  expect(gauge(60).band).toBe(1);
  expect(gauge(80).band).toBe(2);
});

test('with "up" the bands run poor, middle, good from the minimum; their ranges follow the boundaries', () => {
  const one = gauge(84);
  expect(one.bands.map((band) => band.tone)).toEqual(['bad', 'warn', 'good']);
  expect(one.bands.map((band) => [band.from, band.to])).toEqual([
    [0, 60],
    [60, 80],
    [80, 100],
  ]);
});

test('with "down" the bands reverse: low is good', () => {
  const low = gauge(2.6, { ...visual, better: 'down', range: { min: '0', max: '7', cuts: ['3', '5'] } });
  expect(low.bands.map((band) => band.tone)).toEqual(['good', 'warn', 'bad']);
  expect(low.band).toBe(0);
  expect(low.bands[low.band ?? 0]?.tone).toBe('good');
});

test('a value past the maximum fills the arc and says so; below the minimum it fills none', () => {
  const above = gauge(112);
  expect(above.beyond).toBe('above');
  expect(above.fraction).toBe(1);
  expect(above.band).toBe(2);
  const below = gauge(-4);
  expect(below.beyond).toBe('below');
  expect(below.fraction).toBe(0);
  expect(below.band).toBe(0);
});

test('a value exactly on the maximum or the minimum is within the range', () => {
  expect(gauge(100).beyond).toBeNull();
  expect(gauge(0).beyond).toBeNull();
});

test('DECIMAL text is read as a number and the cell keeps its digits', () => {
  const one = gauge('84.50');
  expect(one.valueNumber).toBe(84.5);
  expect(one.value).toBe('84.50');
});

test('a NULL value has no band and an empty arc', () => {
  const one = gauge(null);
  expect(one.band).toBeNull();
  expect(one.fraction).toBe(0);
});

test('boundaries that are not strictly inside the range, in order, ask for ordered boundaries', () => {
  const problem = { ok: false, problem: { kind: 'gauge_range' } };
  const rows = result(['score'], [[1]]);
  for (const range of [
    { min: '0', max: '100', cuts: ['80', '60'] },
    { min: '0', max: '100', cuts: ['60', '60'] },
    { min: '0', max: '100', cuts: ['0', '80'] },
    { min: '0', max: '100', cuts: ['60', '100'] },
    { min: '50', max: '10', cuts: ['20', '30'] },
    { min: '0', max: '100', cuts: ['x', '80'] },
    { min: '', max: '100', cuts: ['60', '80'] },
  ] satisfies NonNullable<VisualConfig['range']>[]) {
    expect(computeGauge(rows, { ...visual, range })).toEqual(problem);
  }
  expect(computeGauge(rows, { x: null, y: ['score'], money: [] })).toEqual(problem);
});

test('a value column left empty is the first numeric column, and a saved one stays', () => {
  const saved = computeGauge(result(['score'], [[84]]), visual);
  expect(saved.ok).toBe(true);
  expect(computeGauge(result(['score'], [[84]]), { ...visual, y: [] })).toEqual(saved);
  expect(computeGauge(result(['name', 'score', 'other'], [['a', 84, 1]]), { ...visual, y: [] })).toEqual(saved);
  expect(computeGauge(result(['score', 'other'], [[84, 1]]), { ...visual, y: ['other'] })).toMatchObject({ ok: true, gauge: { valueNumber: 1 } });
});

test('a column the result does not have is named; no numeric column asks for one; an empty result is empty', () => {
  expect(computeGauge(result(['other'], [[1]]), visual)).toEqual({ ok: false, problem: { kind: 'missing_column', column: 'score' } });
  expect(computeGauge(result(['score'], [['high']]), { ...visual, y: [] })).toEqual({ ok: false, problem: { kind: 'no_value' } });
  expect(computeGauge(result(['score'], []), visual)).toEqual({ ok: false, problem: { kind: 'empty' } });
});

test('the radius stops at 130 and the arc keeps room for its labels', () => {
  const wide = gaugeGeometry(900, 600);
  expect(wide.radius).toBe(130);
  const narrow = gaugeGeometry(180, 140);
  expect(narrow.radius).toBeLessThanOrEqual(180 / 2 - 34);
  expect(narrow.radius).toBeGreaterThanOrEqual(36);
});

test('the boundary labels need 120px of height and 200px of width', () => {
  expect(gaugeGeometry(300, 140).labelCuts).toBe(true);
  expect(gaugeGeometry(300, 110).labelCuts).toBe(false);
  expect(gaugeGeometry(190, 200).labelCuts).toBe(false);
});

test('on the answer stage the radius follows the box', () => {
  expect(gaugeGeometry(1100, 500, true).radius).toBe(500 - 26 - 26);
  expect(gaugeGeometry(400, 600, true).radius).toBe(400 / 2 - 34);
  expect(gaugeGeometry(1100, 500, true).stroke).toBeGreaterThan(14);
});

test('the arc is a seventh of the radius, between 9 and 14px', () => {
  expect(gaugeGeometry(900, 600).stroke).toBe(14);
  expect(gaugeGeometry(160, 100).stroke).toBe(9);
});

test('an arc runs clockwise from the left end to the right end through the top', () => {
  expect(arcPath({ x: 100, y: 100 }, 50, 0, 1)).toBe('M50,100A50,50 0 0 1 150,100');
  expect(arcPath({ x: 100, y: 100 }, 50, 0, 0.5)).toBe('M50,100A50,50 0 0 1 100,50');
});

test('a point on the arc sits at its share of the half circle', () => {
  const quarter = arcPoint({ x: 100, y: 100 }, 50, 0.25);
  expect(quarter.x).toBeCloseTo(100 - 50 * Math.cos(Math.PI / 4));
  expect(quarter.y).toBeCloseTo(100 - 50 * Math.sin(Math.PI / 4));
});
