import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { Cell, QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { CardContext } from '../drillContext';
import { computeSankey, nodeValue, sankeyText, type Sankey } from './sankey';
import { SankeyChart } from './SankeyChart';
import { layoutSankey, type SankeyLayout } from './sankeyLayout';
import { SankeyList } from './SankeyList';
import { SankeyPlot } from './SankeyPlot';

const visual: VisualConfig = { x: 'src', target: 'dst', y: ['value'], money: ['value'] };
const size = { width: 620, height: 300 };
const sample = [['A', 'C', '10.20'], ['B', 'C', '2.05'], ['C', 'D', 8], ['B', 'E', 5]];

function result(rows: Cell[][]): QueryResult {
  return { columns: ['src', 'dst', 'value'], rows, truncated: false };
}

function chart(rows: Cell[][] = sample): Sankey {
  const answer = computeSankey(result(rows), visual);
  if (!answer.ok) throw new Error(answer.problem);
  return answer.chart;
}

function draw(data: Sankey): SankeyLayout {
  const layout = layoutSankey(data, size, 2, false);
  if (!layout) throw new Error('expected a plot');
  return layout;
}

test('a shared node keeps its larger volume, and only the first stage contributes to the total', () => {
  const data = chart();
  expect(data.layers.map((layer) => layer.map((node) => node.name))).toEqual([['A', 'B'], ['C'], ['E', 'D']]);
  expect(data.count).toBe(5);
  expect(data.total).toBe('17.25');
  expect(data.money).toBe(true);
  const c = data.layers[1]?.[0];
  if (!c) throw new Error('missing middle node');
  expect(nodeValue(c)).toBe('12.25');
  expect(sankeyText(data, 'Sample')).toContain('17.25');
  expect(sankeyText(data, 'Sample')).toContain(t('money.riyal'));
});

test('resolves configured fields by name, retaining duplicate paths and exact numeric text', () => {
  const answer = computeSankey({
    columns: ['dst', 'value', 'ignored', 'src'],
    rows: [['B', '9007199254740993.20', null, 'A'], ['B', '0.10', 0, 'A']],
    truncated: false,
  }, visual);
  if (!answer.ok) throw new Error(answer.problem);
  expect(answer.chart.total).toBe('9007199254740993.30');
  expect(answer.chart.flows).toHaveLength(2);
  expect(answer.chart.count).toBe(2);
});

test('a blocked downstream sink is not mistaken for a node on the loop', () => {
  const data = computeSankey(result([['B', 'sink', 1], ['B', 'A', 1], ['A', 'B', 1]]), visual);
  expect(data).toMatchObject({ ok: false, problem: 'cycle', name: expect.stringMatching(/^[AB]$/) });
  expect(computeSankey(result([['A', 'A', 1]]), visual)).toEqual({ ok: false, problem: 'cycle', name: 'A' });
});

test('missing, reused and ambiguous fields fail before reading a partial graph', () => {
  for (const target of [undefined, 'src', 'absent', 'value']) {
    expect(computeSankey(result(sample), { ...visual, target })).toEqual({ ok: false, problem: 'columns' });
  }
  expect(computeSankey({ ...result(sample), columns: ['src', 'dst', 'value', 'src'] }, visual)).toEqual({ ok: false, problem: 'columns' });
  expect(computeSankey({ ...result(sample), truncated: true }, visual)).toEqual({ ok: false, problem: 'truncated' });
  expect(computeSankey(result([]), visual)).toEqual({ ok: false, problem: 'empty' });
});

test.each([null, '  ', 5, false])('invalid node labels are not silently renamed (%#)', (name) => {
  expect(computeSankey(result([[name, 'B', 3]]), visual)).toEqual({ ok: false, problem: 'names' });
});

test.each([null, 'n/a', '0', '01', true, 0, -1, Infinity, NaN, '9'.repeat(1025)])('rejects invalid flow weights (%#)', (value) => {
  expect(computeSankey(result([...sample, ['B', 'Z', value]]), visual)).toEqual({ ok: false, problem: 'amount' });
});

test('nonfinite totals fail before layout', () => {
  const rows = [['a', 'b', Number.MAX_VALUE], ['a', 'c', Number.MAX_VALUE]];
  expect(computeSankey(result(rows), visual)).toEqual({ ok: false, problem: 'amount' });
});

test('both ends use the same scale and stay within their nodes without changing the data', () => {
  const data = chart();
  const { boxes, ribbons } = draw(data);
  const scale = ribbons[0]?.thickness ?? 0;
  const value = ribbons[0]?.flow.weight ?? 1;
  for (const { flow, start, end, path, thickness } of ribbons) {
    const source = boxes.find((box) => box.node === flow.source);
    const target = boxes.find((box) => box.node === flow.target);
    if (!source || !target) throw new Error('missing node');
    expect(path).not.toMatch(/NaN|Infinity/);
    expect(target.x).toBeGreaterThan(source.x);
    expect(thickness / flow.weight).toBeCloseTo(scale / value);
    expect(start).toBeGreaterThanOrEqual(source.y);
    expect(end).toBeGreaterThanOrEqual(target.y);
    expect(start + thickness).toBeLessThanOrEqual(source.y + source.height + 1e-6);
    expect(end + thickness).toBeLessThanOrEqual(target.y + target.height + 1e-6);
  }
  expect(data.flows.map((flow) => flow.cell)).toEqual(['10.20', '2.05', 8, 5]);
});

test('small cards, four stages on the phone, and oversized graphs use the ranked list', () => {
  const data = chart([['A', 'B', 1], ['B', 'C', 1], ['C', 'D', 1]]);
  expect(layoutSankey(data, size, 2, true)).toBeNull();
  expect(layoutSankey(data, size, 2, false)).not.toBeNull();
  expect(layoutSankey(data, size, 1, false)).toBeNull();
  expect(layoutSankey(data, { ...size, width: 299 }, 2, false)).toBeNull();
  const hub = (n: number) => chart(Array.from({ length: n }, (_, i) => ['a', String(i), 3]));
  const small = { ...size, width: 399 };
  expect(layoutSankey(hub(19), small, 2, false)).not.toBeNull();
  expect(layoutSankey(hub(20), small, 2, false)).toBeNull();
  expect(layoutSankey(hub(40), size, 2, false)).toBeNull();
});

test('a difference too small for a double is preserved in ranking and node labels', () => {
  const data = chart([['B', 'C', '9007199254740993.10'], ['A', 'B', '9007199254740993.20']]);
  const middle = data.layers[1]?.[0];
  if (!middle) throw new Error('missing shared node');
  expect(nodeValue(middle)).toBe('9007199254740993.20');
  expect(sankeyText(data, 'Orders')).toContain('9,007,199,254,740,993.20');
  const html = renderToStaticMarkup(<SankeyList chart={data} summary="orders" size={size} />);
  expect(html.indexOf('9,007,199,254,740,993.20')).toBeLessThan(html.indexOf('9,007,199,254,740,993.10'));
});

test('a tiny positive flow retains finite geometry', () => {
  const { ribbons } = draw(chart([['A', 'B', Number.MIN_VALUE]]));
  expect(ribbons[0]?.path).not.toMatch(/NaN|Infinity/);
  expect(ribbons[0]?.thickness).toBe(size.height);
});

test('the maximum 40 nodes and 120 ribbons fit, one more ribbon switches to the list', () => {
  const full = Array.from({ length: 120 }, (_, i) => ['src' + String(i % 20), 'dst' + String((i + Math.floor(i / 20)) % 20), i + 1]);
  const data = chart(full);
  expect(draw(data).ribbons).toHaveLength(120);
  const overflow = chart([...full, ['src0', 'dst0', 1234]]);
  expect(layoutSankey(overflow, size, 2, false)).toBeNull();
  const html = renderToStaticMarkup(<SankeyList chart={overflow} summary="summary" size={size} />);
  expect(html.indexOf('1,234')).toBeLessThan(html.indexOf('120</'));
  expect(html).toContain('1,234');
  expect(html).toContain('<ul');
  expect(html).not.toContain('<button');
  expect(html).toContain(t('money.riyal'));
});

test('the drawing has a single tab stop and only roots can open rows', () => {
  const layout = draw(chart());
  const html = renderToStaticMarkup(
    <CardContext.Provider value={{ id: 5, title: 't', rows: true, off: false }}>
      <SankeyPlot layout={layout} money={false} source="src" size={size} summary="flow summary" />
    </CardContext.Provider>,
  );
  expect(html).toContain('role="img" aria-label="flow summary"');
  expect(html.match(/tabindex="0"/gi)).toHaveLength(1);
  expect(html.match(/data-mark=/g)).toHaveLength(2);
  expect(html).toContain('data-value="A"');
  expect(html).toContain('data-value="B"');
  expect(html).not.toContain('data-value="C"');
});

test('the chart reports the actual loop node and explains truncated data in the current language', () => {
  const loop = renderToStaticMarkup(<SankeyChart result={result([['loopname', 'loopname', 1]])} visual={visual} title="t" rows={2} />);
  expect(loop).toContain('role="alert"');
  expect(loop).toContain('loopname');
  const cut = renderToStaticMarkup(<SankeyChart result={{...result(sample), truncated: true}} visual={visual} title="t" rows={2} />);
  expect(cut).toContain(t('sankey.truncated'));
});
