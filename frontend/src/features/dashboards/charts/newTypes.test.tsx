import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { Cell, QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { ChartSkeleton } from './ChartSkeleton';
import { ComboChart } from './ComboChart';
import { FunnelChart } from './FunnelChart';
import { GaugeCard } from './GaugeCard';
import { HBarChart } from './HBarChart';
import { KpiSeriesCard } from './KpiSeriesCard';
import { ProgressCard } from './ProgressCard';

function result(columns: string[], rows: Cell[][]): QueryResult {
  return { columns, rows, truncated: false };
}

const none = { x: null, y: [], money: [] } satisfies VisualConfig;

test('KPI series: the figure, the change in its tone, and the previous period named; no line until the cell is measured', () => {
  const months = result(['month', 'revenue'], [['2026-11', 1142700], ['2026-12', 1284500]]);
  const html = renderToStaticMarkup(
    <KpiSeriesCard result={months} visual={{ x: 'month', y: ['revenue'], money: ['revenue'], kpi_mode: 'series' }} title="الإيرادات" rows={1} />,
  );
  expect(html).toContain('1,284,500');
  // The comparison is a sentence: which way and by how much, then the figure it is against and its period.
  expect(html).toContain('أعلى بـ<span dir="ltr" class="inline-block">12.4%</span>');
  expect(html).toContain('1,142,700');
  expect(html).toContain('في نوفمبر');
  expect(html).toContain('text-up');
  expect(html).toContain(t('money.riyal'));
});

test('KPI series with "down" as better colours a rise coral', () => {
  const rise = result(['month', 'returns'], [['2026-11', 4], ['2026-12', 5]]);
  const html = renderToStaticMarkup(
    <KpiSeriesCard result={rise} visual={{ x: 'month', y: ['returns'], money: [], kpi_mode: 'series', better: 'down' }} title="x" rows={1} />,
  );
  expect(html).toContain('text-down');
  expect(html).not.toContain('text-up');
});

test('KPI series with the wrong columns says what it needs, in Arabic', () => {
  const html = renderToStaticMarkup(<KpiSeriesCard result={result(['a'], [[1]])} visual={{ ...none, kpi_mode: 'series' }} title="x" rows={1} />);
  expect(html).toContain(t('chart.kpi_series_columns'));
});

test('progress: the figure, the goal, the share, and what remains, with the track hidden from readers', () => {
  const html = renderToStaticMarkup(
    <ProgressCard result={result(['sales'], [[431200]])} visual={{ x: null, y: ['sales'], money: [], goal: { value: '500000' } }} title="المبيعات" />,
  );
  expect(html).toContain('431,200');
  expect(html).toContain('500,000');
  expect(html).toContain('86.2%');
  expect(html).toContain('68,800');
  expect(html).toContain('المبيعات: 431,200 من هدف 500,000، أي 86.2%.');
  expect(html).toContain('aria-hidden="true"');
});

test('progress past the goal: the overshoot in the good colour, or coral for a budget', () => {
  const visual: VisualConfig = { x: null, y: ['sales'], money: [], goal: { value: '500000' } };
  const rows = result(['sales'], [[538400]]);
  const good = renderToStaticMarkup(<ProgressCard result={rows} visual={visual} title="x" />);
  expect(good).toContain('7.7%');
  expect(good).toContain(t('progress.over_by'));
  expect(good).toContain('bg-up');
  const budget = renderToStaticMarkup(<ProgressCard result={rows} visual={{ ...visual, better: 'down' }} title="x" />);
  expect(budget).toContain('bg-down');
});

test('progress with a goal of zero says the goal must be above zero', () => {
  const html = renderToStaticMarkup(
    <ProgressCard result={result(['sales'], [[1]])} visual={{ x: null, y: ['sales'], money: [], goal: { value: '0' } }} title="x" />,
  );
  expect(html).toContain(t('chart.progress_goal'));
});

const gaugeVisual: VisualConfig = { x: null, y: ['score'], money: [], range: { min: '0', max: '100', cuts: ['60', '80'] } };

test('gauge: the sentence for readers on the drawing, and the key of three bands in a tall cell', () => {
  const html = renderToStaticMarkup(<GaugeCard result={result(['score'], [[84]])} visual={gaugeVisual} title="رضا العملاء" rows={2} />);
  expect(html).toContain('رضا العملاء: 84 على مدى من 0 إلى 100، في نطاق جيد (80 إلى 100).');
  expect(html).toContain('aria-current="true"');
  expect([t('gauge.band_poor'), t('gauge.band_mid'), t('gauge.band_good')].every((name) => html.includes(name))).toBe(true);
});

test('gauge: a one by one cell has no key, because the band inside the arc says it', () => {
  const html = renderToStaticMarkup(<GaugeCard result={result(['score'], [[84]])} visual={gaugeVisual} title="x" rows={1} />);
  expect(html).not.toContain('aria-current');
});

test('gauge with boundaries out of order says so', () => {
  const html = renderToStaticMarkup(
    <GaugeCard result={result(['score'], [[1]])} visual={{ ...gaugeVisual, range: { min: '0', max: '100', cuts: ['80', '60'] } }} title="x" rows={2} />,
  );
  expect(html).toContain(t('chart.gauge_range'));
});

const cities = result(['city', 'orders', 'previous_orders'], [['الرياض', 3120, 2870], ['جدة', 2240, 2310], ['تبوك', 210, 198]]);

test('horizontal bars: a list of label and value, the comparison in prev, the legend and the footer total in a tall cell', () => {
  const html = renderToStaticMarkup(
    <HBarChart result={cities} visual={{ x: 'city', y: ['orders', 'previous_orders'], money: [] }} title="الطلبات" rows={2} />,
  );
  expect(html).toContain('<ul');
  expect(html).toContain('الرياض');
  expect(html).toContain('3,120');
  expect(html).toContain('2,870');
  expect(html).toContain('الأعلى الرياض 3,120، والأدنى تبوك 210');
  expect(html).toContain(`${t('chart.total')} `);
  expect(html).toContain('5,570');
});

test('horizontal bars in a one-row cell drop the footer', () => {
  const html = renderToStaticMarkup(
    <HBarChart result={cities} visual={{ x: 'city', y: ['orders'], money: [] }} title="x" rows={1} />,
  );
  expect(html).not.toContain(t('chart.total'));
});

test('horizontal bars give a long label whole in its title, cut by the layout', () => {
  const long = result(['city', 'orders'], [['الدمام والخبر والظهران والجبيل', 1180]]);
  const html = renderToStaticMarkup(<HBarChart result={long} visual={{ x: 'city', y: ['orders'], money: [] }} title="x" rows={2} />);
  expect(html).toContain('title="الدمام والخبر والظهران والجبيل"');
  expect(html).toContain('truncate');
});

test('horizontal bars draw a bounded number of rows to measure, and still count and total them all', () => {
  const many = result(['city', 'orders'], Array.from({ length: 3_000 }, (_, i) => [`city ${String(i)}`, 1]));
  const html = renderToStaticMarkup(<HBarChart result={many} visual={{ x: 'city', y: ['orders'], money: [] }} title="x" rows={2} />);
  expect(html.split('data-row').length - 1).toBe(200);
  expect(html).toContain('2,800');
  expect(html).toContain('3,000');
});

const steps = result(
  ['step', 'sessions'],
  [['زيارة المتجر', 48200], ['مشاهدة منتج', 29940], ['الإضافة إلى السلة', 8410], ['بدء الدفع', 3120], ['إتمام الشراء', 1930]],
);

test('funnel: an ordered list of steps with counts and shares of the first, the conversions between, the lowest in coral', () => {
  const html = renderToStaticMarkup(<FunnelChart result={steps} visual={{ x: 'step', y: ['sessions'], money: [] }} rows={2} />);
  expect(html).toContain('<ol');
  expect(html).toContain('100.0%');
  expect(html).toContain('4.0%');
  expect(html).toContain('28.1%');
  expect(html).toContain(t('funnel.from_previous_worst'));
  expect(html.split(t('funnel.from_previous_worst')).length - 1).toBe(1);
  expect(html).toContain('أكبر انخفاض بعد مشاهدة منتج');
});

test('funnel with a first step of zero says its shares cannot be counted', () => {
  const html = renderToStaticMarkup(<FunnelChart result={result(['step', 'n'], [['a', 0]])} visual={{ x: 'step', y: ['n'], money: [] }} rows={2} />);
  expect(html).toContain(t('chart.funnel_first_zero'));
});

// The canvas reads its colours and the page direction from the document.
beforeEach(() => {
  vi.stubGlobal('document', { documentElement: { dataset: {} } });
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '#888888', direction: 'rtl' }));
});
afterEach(() => vi.unstubAllGlobals());

test('combo: the drawing carries the sentence for readers, and the legend names a line on the second axis', () => {
  const days = result(['day', 'revenue', 'rate'], [['2026-12-01', 37900, 2.5], ['2026-12-02', 49000, 3.1]]);
  const html = renderToStaticMarkup(<ComboChart title="t" result={days} visual={{ x: 'day', y: ['revenue', 'rate'], money: [], lines: ['rate'] }} rows={2} />);
  expect(html).toContain('role="img"');
  expect(html).toContain('رسم مركّب: revenue أعمدة وrate خط على محور ثانٍ');
  expect(html).toContain(t('combo.right_axis'));
});

test('combo with only bars asks for a line as well', () => {
  const days = result(['day', 'revenue', 'rate'], [['2026-12-01', 1, 2]]);
  const html = renderToStaticMarkup(<ComboChart title="t" result={days} visual={{ x: 'day', y: ['revenue', 'rate'], money: [], lines: [] }} rows={2} />);
  expect(html).toContain(t('chart.combo_kinds'));
});

test('while a type loads its skeleton is in its own shape and says it is loading', () => {
  for (const kind of ['kpi', 'progress', 'gauge', 'hbar', 'funnel', 'combo'] as const) {
    const html = renderToStaticMarkup(<ChartSkeleton kind={kind} />);
    expect(html).toContain(`aria-label="${t('state.loading')}"`);
    expect(html).toContain('animate-pulse');
  }
  expect(renderToStaticMarkup(<ChartSkeleton kind="gauge" />)).toContain('<path');
});
