import { expect, test } from 'vitest';

import type { Cell, QueryResult, VisualConfig } from '../../../api/types';
import { computeCombo } from './combo';
import { computeFunnel } from './funnel';
import { computeGauge } from './gauge';
import { computeHBar } from './hbar';
import { computeKpiSeries } from './kpiSeries';
import { computeProgress } from './progress';
import { comboText, funnelText, gaugeText, hbarText, kpiSeriesText, progressText } from './readerText';

function result(columns: string[], rows: Cell[][]): QueryResult {
  return { columns, rows, truncated: false };
}

function ok<T extends { ok: boolean }>(computed: T): Extract<T, { ok: true }> {
  if (!computed.ok) {
    throw new Error('expected a computed card');
  }
  return computed as Extract<T, { ok: true }>;
}

const REVENUE = [982400, 1013800, 1105200, 1046900, 1121500, 1088300, 1154700, 1197600, 1133900, 1208100, 1142700, 1284500];

test('KPI series: the figure, the change against the period before, whether it is good, and the span', () => {
  const rows = REVENUE.map((value, index): Cell[] => [`2026-${String(index + 1).padStart(2, '0')}`, value]);
  const visual: VisualConfig = { x: 'month', y: ['revenue'], money: ['revenue'], kpi_mode: 'series' };
  const { series } = ok(computeKpiSeries(result(['month', 'revenue'], rows), visual));
  expect(kpiSeriesText('الإيرادات الشهرية', series, 'up')).toBe(
    'الإيرادات الشهرية: 1,284,500 ريال في ديسمبر 2026، ارتفاع 12.4% عن نوفمبر 2026 (1,142,700)، وهو اتجاه جيد. السلسلة 12 فترة من يناير 2026 إلى ديسمبر 2026.',
  );
  expect(kpiSeriesText('الإيرادات الشهرية', series, 'down')).toContain('وهو اتجاه غير مرغوب');
});

test('KPI series: a fall, a flat change, and one period alone', () => {
  const visual: VisualConfig = { x: 'month', y: ['rate'], money: [], kpi_mode: 'series' };
  const fall = ok(computeKpiSeries(result(['month', 'rate'], [['2026-11', 5], ['2026-12', 4]]), visual)).series;
  expect(kpiSeriesText('نسبة الإرجاع', fall, 'down')).toBe(
    'نسبة الإرجاع: 4 في ديسمبر 2026، انخفاض 20.0% عن نوفمبر 2026 (5)، وهو اتجاه جيد. السلسلة فترتان من نوفمبر 2026 إلى ديسمبر 2026.',
  );
  const flat = ok(computeKpiSeries(result(['month', 'rate'], [['2026-11', 5], ['2026-12', 5]]), visual)).series;
  expect(kpiSeriesText('نسبة الإرجاع', flat, 'up')).toContain('بلا تغيّر عن نوفمبر 2026 (5)');
  const alone = ok(computeKpiSeries(result(['month', 'rate'], [['2026-12', 5]]), visual)).series;
  expect(kpiSeriesText('نسبة الإرجاع', alone, 'up')).toBe('نسبة الإرجاع: 5 في ديسمبر 2026.');
});

test('progress: the value against the goal, and the words past the goal', () => {
  const visual: VisualConfig = { x: null, y: ['sales'], money: [], goal: { value: '500000' } };
  const under = ok(computeProgress(result(['sales'], [[431200]]), visual)).progress;
  expect(progressText('مبيعات ديسمبر مقابل الهدف', under)).toBe('مبيعات ديسمبر مقابل الهدف: 431,200 من هدف 500,000، أي 86.2%.');
  const over = ok(computeProgress(result(['sales'], [[538400]]), visual)).progress;
  expect(progressText('مبيعات ديسمبر مقابل الهدف', over)).toBe('مبيعات ديسمبر مقابل الهدف: 538,400 من هدف 500,000، أي 107.7%، تجاوز الهدف.');
});

test('gauge: the value on its range, in its band; and past either end', () => {
  const visual: VisualConfig = { x: null, y: ['score'], money: [], range: { min: '0', max: '100', cuts: ['60', '80'] } };
  const good = ok(computeGauge(result(['score'], [[84]]), visual)).gauge;
  expect(gaugeText('رضا العملاء', good)).toBe('رضا العملاء: 84 على مدى من 0 إلى 100، في نطاق جيد (80 إلى 100).');
  const above = ok(computeGauge(result(['score'], [[112]]), visual)).gauge;
  expect(gaugeText('رضا العملاء', above)).toBe('رضا العملاء: 112 على مدى من 0 إلى 100، في نطاق جيد (80 إلى 100). القيمة فوق الحد الأعلى.');
  const below = ok(computeGauge(result(['score'], [[-3]]), visual)).gauge;
  expect(gaugeText('رضا العملاء', below)).toContain('القيمة تحت الحد الأدنى.');
});

test('horizontal bars: categories, series, the highest and the lowest', () => {
  const rows: Cell[][] = [['الرياض', 3120, 2870], ['جدة', 2240, 2310], ['تبوك', 210, 198]];
  const both = ok(computeHBar(result(['city', 'orders', 'previous_orders'], rows), { x: 'city', y: ['orders', 'previous_orders'], money: [] })).hbar;
  expect(hbarText('الطلبات حسب المدينة', both)).toBe(
    'أعمدة أفقية: الطلبات حسب المدينة، 3 فئات وسلسلتان، orders وprevious_orders. الأعلى الرياض 3,120، والأدنى تبوك 210.',
  );
  const one = ok(computeHBar(result(['city', 'orders'], rows.map((row) => row.slice(0, 2))), { x: 'city', y: ['orders'], money: [] })).hbar;
  expect(hbarText('الطلبات حسب المدينة', one)).toBe('أعمدة أفقية: الطلبات حسب المدينة، 3 فئات. الأعلى الرياض 3,120، والأدنى تبوك 210.');
});

test('combo: which series are bars and which a line, the span, and the highest bar', () => {
  const days = result(
    ['day', 'revenue', 'rate'],
    [['2026-11-07', 37900, 2.5], ['2026-11-08', 49000, 2.9], ['2026-11-09', 41300, 3.1]],
  );
  const visual: VisualConfig = { x: 'day', y: ['revenue', 'rate'], money: [], lines: ['rate'] };
  const { combo } = ok(computeCombo(days, visual));
  expect(comboText(combo)).toBe(
    'رسم مركّب: revenue أعمدة وrate خط على محور ثانٍ، 3 فترات من 7 نوفمبر إلى 9 نوفمبر. أعلى revenue 49,000 في 8 نوفمبر.',
  );
  const sameAxis = ok(computeCombo(days, { ...visual, second_axis: false })).combo;
  expect(comboText(sameAxis)).not.toContain('محور ثانٍ');
});

test('funnel: the first step, the last, its share of the first, and the biggest drop', () => {
  const steps = result(
    ['step', 'sessions'],
    [['زيارة المتجر', 48200], ['مشاهدة منتج', 29940], ['الإضافة إلى السلة', 8410], ['بدء الدفع', 3120], ['إتمام الشراء', 1930]],
  );
  const { funnel } = ok(computeFunnel(steps, { x: 'step', y: ['sessions'], money: [] }));
  expect(funnelText(funnel)).toBe(
    'قمع من 5 مراحل: زيارة المتجر 48,200، وينتهي بإتمام الشراء 1,930، أي 4.0% من الأولى. أكبر انخفاض بعد مشاهدة منتج.',
  );
  const one = ok(computeFunnel(result(['step', 'sessions'], [['زيارة', 10]]), { x: 'step', y: ['sessions'], money: [] })).funnel;
  expect(funnelText(one)).toBe('قمع من مرحلة واحدة: زيارة 10.');
});

test('horizontal bars read the original decimal labels at the extremes', () => {
  const source = result(['city', 'n'], [['a', '9007199254740993.20'], ['b', '-9007199254740992.10']]);
  const bars = ok(computeHBar(source, { x: 'city', y: ['n'], money: [] })).hbar;
  const spoken = hbarText('Sales', bars);
  expect(spoken).toContain('9,007,199,254,740,993.20');
  expect(spoken).toContain('−9,007,199,254,740,992.10');
});
