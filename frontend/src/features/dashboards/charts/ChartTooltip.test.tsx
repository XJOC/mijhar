import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { ChartData } from './chartData';
import { ChartTooltip } from './ChartTooltip';
import type { ChartTip } from './tooltip';

const total = { name: 'total', values: ['147675.140000'].map(Number), money: true, decimals: 2 };
const orders = { name: 'orders', values: [530], money: false, decimals: null };

function tooltip(series: ChartData['series'], pie = false) {
  const tip: ChartTip = { points: series.map((one, at) => ({ series: at, index: 0, value: one.values[0] ?? null })), x: 10, y: 10, box: 400, flip: false, centred: pie };
  const data = { labels: ['2026-05'], shown: ['مايو'], series, other: false };
  return renderToStaticMarkup(<ChartTooltip tip={tip} data={data} colors={['#111111', '#222222']} pie={pie} shares={pie ? ['23.0%'] : []} dir="rtl" />);
}

test("one series is read on one line, without the measure's name that the card's title already says", () => {
  const html = tooltip([total]);
  expect(html).toContain('مايو');
  expect(html).toContain('147,675.14');
  expect(html).not.toContain('total');
});

test('several series keep their names and colours, since only those tell them apart', () => {
  const html = tooltip([total, orders]);
  for (const text of ['مايو', 'total', 'orders', '530', '#111111', '#222222']) {
    expect(html).toContain(text);
  }
});

test('a slice keeps its colour and its share', () => {
  const html = tooltip([total], true);
  expect(html).toContain('#111111');
  expect(html).toContain('23.0%');
  expect(html).not.toContain('total');
});
