import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { Cell, ChartType, QueryResult, VisualConfig } from '../../../api/types';
import { t, type MessageKey } from '../../../i18n';
import { drawsBarList } from './barLayout';
import { ComboChart } from './ComboChart';
import { FunnelChart } from './FunnelChart';
import { GaugeCard } from './GaugeCard';
import { HBarChart } from './HBarChart';
import { KpiSeriesCard } from './KpiSeriesCard';
import { ProgressCard } from './ProgressCard';
import { ResultChart } from './ResultChart';

// The canvas reads its colours and the page direction from the document.
beforeEach(() => {
  vi.stubGlobal('document', { documentElement: { dataset: {} }, createElement: () => ({ getContext: () => null }) });
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '#888888', direction: 'rtl' }));
});
afterEach(() => vi.unstubAllGlobals());

function result(columns: string[], rows: Cell[][]): QueryResult {
  return { columns, rows, truncated: false };
}

const blank: VisualConfig = { x: null, y: [], money: [] };

const months = result(
  ['month', 'orders', 'revenue'],
  [
    ['2026-10', 10, '1208.10'],
    ['2026-11', 12, '1142.70'],
    ['2026-12', 14, '1284.50'],
  ],
);
const cities = result(['city', 'orders', 'revenue'], [['الرياض', 3120, 1500], ['جدة', 2240, 900], ['تبوك', 210, 40]]);
const steps = result(['step', 'sessions'], [['زيارة', 48200], ['سلة', 8410], ['شراء', 1930]]);
const score = result(['team', 'score'], [['المبيعات', 84]]);

/** What a card draws for a type, from the result and the card's settings. */
type Draw = (from: QueryResult, visual: VisualConfig) => ReactElement;

const cases: { type: ChartType; from: QueryResult; saved: VisualConfig; draw: Draw }[] = [
  {
    type: 'line',
    from: months,
    saved: { x: 'month', y: ['orders', 'revenue'], money: [] },
    draw: (from, visual) => <ResultChart result={from} visual={visual} type="line" label="خط" cols={2} rows={2} />,
  },
  {
    type: 'area',
    from: months,
    saved: { x: 'month', y: ['orders', 'revenue'], money: [] },
    draw: (from, visual) => <ResultChart result={from} visual={visual} type="area" label="مساحة" cols={2} rows={2} />,
  },
  {
    type: 'bar',
    from: months,
    saved: { x: 'month', y: ['orders', 'revenue'], money: [] },
    draw: (from, visual) => <ResultChart result={from} visual={visual} type="bar" label="أعمدة" cols={2} rows={2} />,
  },
  {
    type: 'bar',
    from: result(['city', 'orders'], [['الرياض', 3120], ['جدة', 2240]]),
    saved: { x: 'city', y: ['orders'], money: [] },
    draw: (from, visual) => <ResultChart result={from} visual={visual} type="bar" label="قائمة" cols={2} rows={2} />,
  },
  {
    type: 'pie',
    from: cities,
    saved: { x: 'city', y: ['orders'], money: [] },
    draw: (from, visual) => <ResultChart result={from} visual={visual} type="pie" label="دائرة" cols={2} rows={2} />,
  },
  {
    type: 'hbar',
    from: cities,
    saved: { x: 'city', y: ['orders', 'revenue'], money: [] },
    draw: (from, visual) => <HBarChart result={from} visual={visual} title="أفقية" rows={2} />,
  },
  {
    type: 'combo',
    from: months,
    saved: { x: 'month', y: ['orders', 'revenue'], money: [], lines: ['revenue'] },
    draw: (from, visual) => <ComboChart title="t" result={from} visual={visual} rows={2} />,
  },
  {
    type: 'funnel',
    from: steps,
    saved: { x: 'step', y: ['sessions'], money: [] },
    draw: (from, visual) => <FunnelChart result={from} visual={visual} rows={2} />,
  },
  {
    type: 'kpi',
    from: months,
    saved: { x: 'month', y: ['orders'], money: [], kpi_mode: 'series' },
    draw: (from, visual) => <KpiSeriesCard result={from} visual={visual} title="مؤشر" rows={1} />,
  },
  {
    type: 'gauge',
    from: score,
    saved: { x: null, y: ['score'], money: [], range: { min: '0', max: '100', cuts: ['60', '80'] } },
    draw: (from, visual) => <GaugeCard result={from} visual={visual} title="عداد" rows={2} />,
  },
  {
    type: 'progress',
    from: score,
    saved: { x: null, y: ['score'], money: [], goal: { value: '100' } },
    draw: (from, visual) => <ProgressCard result={from} visual={visual} title="تقدم" />,
  },
];

test.each(cases)('$type with no saved axes draws what it draws with the same axes saved', ({ from, saved, draw }) => {
  const html = renderToStaticMarkup(draw(from, saved));
  const auto = renderToStaticMarkup(draw(from, { ...saved, x: null, y: [] }));
  expect(auto).toBe(html);
  for (const key of ['chart.no_axis', 'chart.no_value', 'chart.kpi_series_columns'] as const) {
    expect(auto).not.toContain(t(key));
  }
});

test('a card saved with an x or with value columns keeps them, whatever the pick would be', () => {
  const orders = renderToStaticMarkup(<ResultChart result={months} visual={{ ...blank, x: 'month', y: ['orders'] }} type="line" label="خط" cols={2} rows={2} />);
  const everything = renderToStaticMarkup(<ResultChart result={months} visual={blank} type="line" label="خط" cols={2} rows={2} />);
  expect(orders).not.toBe(everything);
  const byOrders = renderToStaticMarkup(<HBarChart result={cities} visual={{ ...blank, x: 'city', y: ['revenue'] }} title="x" rows={2} />);
  expect(byOrders).toContain('1,500');
  expect(byOrders).not.toContain('3,120');
});

test('the sentence a screen reader gets names the picked columns', () => {
  const html = renderToStaticMarkup(<ComboChart title="t" result={months} visual={{ ...blank, lines: ['revenue'] }} rows={2} />);
  expect(html).toContain('role="img"');
  expect(html).toContain('orders');
  expect(html).toContain('revenue');
});

function drawFor(type: ChartType): Draw {
  const found = cases.find((one) => one.type === type);
  if (found === undefined) {
    throw new Error(`no case for ${type}`);
  }
  return found.draw;
}

test.each<[ChartType, QueryResult, VisualConfig, MessageKey]>([
  ['line', result(['a', 'b'], [['p', 'q']]), blank, 'chart.no_axis'],
  ['pie', result(['n'], [[1]]), blank, 'chart.no_axis'],
  ['funnel', result(['a', 'b'], [['p', 'q']]), blank, 'chart.no_axis'],
  ['kpi', result(['a', 'b'], [['p', 'q']]), { ...blank, kpi_mode: 'series' }, 'chart.kpi_series_columns'],
  ['gauge', result(['a'], [['p']]), { ...blank, range: { min: '0', max: '100', cuts: ['60', '80'] } }, 'chart.no_value'],
  ['progress', result(['a'], [['p']]), { ...blank, goal: { value: '100' } }, 'chart.no_value'],
])('%s with no numeric column to pick keeps its problem', (type, from, visual, message) => {
  expect(renderToStaticMarkup(drawFor(type)(from, visual))).toContain(t(message));
});

test('a bar list is decided on the picked axes: one value column over a few categories', () => {
  const two = result(['city', 'orders'], [['الرياض', 3120], ['جدة', 2240]]);
  expect(drawsBarList('bar', blank, two)).toBe(true);
  expect(drawsBarList('bar', blank, cities)).toBe(false);
  expect(drawsBarList('bar', blank, result(['day', 'orders'], [['2026-12-01', 1], ['2026-12-02', 2]]))).toBe(false);
  expect(drawsBarList('bar', blank, undefined)).toBe(false);
  expect(drawsBarList('line', blank, two)).toBe(false);
});
