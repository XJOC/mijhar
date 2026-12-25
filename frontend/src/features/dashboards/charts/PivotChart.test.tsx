import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { ApiError } from '../../../api/client';
import type { DashboardFilter, QueryResult, VisualConfig } from '../../../api/types';
import { t, type MessageKey } from '../../../i18n';
import { CardBody, type CardFace } from '../CardBody';
import { CardContext, DrillContext } from '../drillContext';
import { PivotChart } from './PivotChart';
import { computePivotSource } from './pivotSource';

const result: QueryResult = {
  columns: ['office', 'month', 'total'],
  rows: [['A', 'Jan', '1.1'], ['A', 'Feb', null], ['B', 'Feb', '2.2']],
  truncated: false,
};
const visual: VisualConfig = { x: 'office', col_col: 'month', y: ['total'], money: [] };
function render(data = result, config = visual) {
  return renderToStaticMarkup(<PivotChart title="Sales" visual={config} rows={2} result={data} />);
}

test('pivot labels both dimensions, marks gaps and sums exact values', () => {
  const table = render();
  expect(table).toContain('Sales · office × month');
  expect(table).toContain('aria-rowcount="5"');
  expect(table).toContain('>3.3<');
  expect(table.split(t('pivot.none'))).toHaveLength(3);
  expect(table).toContain('<tfoot');
});

test('both sides are written as a person reads them, and what a click sends stays as the answer has it', () => {
  const columns: VisualConfig['table_columns'] = [
    { name: 'office', label: 'Branch', hidden: false, values: { A: 'North' } },
    { name: 'month', hidden: false },
  ];
  const dated: QueryResult = { ...result, rows: [['A', '2026-02-01', '1500.60'], ['B', '2026-01-01', '20.10'], ['B', '2026-02-01', '700.40']] };
  const table = render(dated, { ...visual, table_columns: columns });
  expect(table).toContain('Sales · Branch × month');
  expect(table).toContain('>North<');
  expect(table).not.toContain('>A<');
  expect(table.indexOf('يناير')).toBeLessThan(table.indexOf('فبراير'));
  // The cells are whole, and say the rest when asked.
  expect(table).toContain('title="1,500.60">1,501<');
  // One cell leads, in the brand's own colour.
  expect(table.split('bg-accent text-on-accent')).toHaveLength(2);
});

test('row and column totals can be independently hidden', () => {
  for (const rows of [true, false]) {
    for (const cols of [true, false]) {
      const table = render(result, { ...visual, totals: { rows, cols } });
      expect(table.includes('<tfoot')).toBe(cols);
      expect(table.includes('>3.3<')).toBe(rows && cols);
      expect(table.split(t('pivot.total')).length - 1).toBe(Number(rows) + Number(cols));
    }
  }
});

test('repeated pairs visibly retain the first reading', () => {
  const table = render({ ...result, rows: [...result.rows, ['A', 'Jan', 100]] });
  expect(table).toContain(t('pivot.duplicate'));
  expect(table).toContain('>3.3<');
  expect(table).not.toContain('>100<');
});

test('the grid never prints partial totals for missing axes, truncated data or oversized dimensions', () => {
  expect(render(result, { ...visual, col_col: 'office' })).toContain(t('pivot.shape'));
  expect(render(result, { ...visual, x: null })).toContain(t('pivot.shape'));
  expect(render({ ...result, truncated: true })).toContain(t('pivot.cut'));
  expect(render({ ...result, rows: [] })).toContain(t('result.empty'));
  const rows = Array.from({ length: 501 }, (_, i) => [String(i), 'Feb', i]);
  expect(render({ ...result, rows })).toContain(t('pivot.limit'));
});

test('a 500-row result initially draws only the viewport and overscan', () => {
  const rows = Array.from({ length: 500 }, (_, i) => [String(i), 'Feb', i]);
  const table = render({ ...result, rows });
  expect(table).toContain('aria-rowcount="503"');
  expect(table).toContain('aria-rowindex="503"');
  expect(table).not.toContain('aria-rowindex="502"');
  expect(table.split('aria-rowindex=').length).toBeLessThan(30);
});

test('a column header can open rows but never sets a filter with the same name', () => {
  const filters: DashboardFilter[] = ['office', 'month'].map((name) => ({
    name, label: name, kind: 'text', multiple: false, allowed_values: [],
  }));
  for (const rows of [false, true]) {
    const table = renderToStaticMarkup(
      <CardContext.Provider value={{ id: 1, title: 'sales', rows, off: false }}>
        <DrillContext.Provider value={{ filters, applied: {}, pick: () => undefined }}>
          <PivotChart title="Sales" visual={visual} rows={2} result={result} />
        </DrillContext.Provider>
      </CardContext.Provider>,
    );
    const [header, body] = table.split('</thead>');
    expect(header?.includes('<button')).toBe(rows);
    expect(body).toContain('<button');
  }
});

const levels: VisualConfig = {
  x: 'Region', col_col: 'Channel', y: ['Buyers'], money: ['Sales', 'Average'], click: 'off',
  pivot_levels: {
    children: ['City', 'Branch'],
    measures: [
      { as: 'Sales', fn: 'sum' }, { as: 'Orders', fn: 'count' },
      { as: 'Average', fn: 'avg' }, { as: 'Buyers', fn: 'distinct' },
    ],
  },
};

const grouped: QueryResult = {
  columns: ['__level', '__all', 'Region', 'City', 'Branch', 'Channel', 'Sales', 'Orders', 'Average', 'Buyers'],
  truncated: false,
  rows: [
    [0, 0, null, null, null, 'Store', 150, 5, 30, 3],
    [0, 0, null, null, null, 'Web', 150, 5, 37.5, 3],
    [0, 1, null, null, null, null, 300, 10, '33.333333', 4],
    [1, 0, 'Central', null, null, 'Store', 10, 3, '3.333333', 2],
    [1, 0, 'Central', null, null, 'Web', 60, 4, 20, 2],
    [1, 1, 'Central', null, null, null, 70, 7, '11.666667', 3],
    [1, 0, 'West', null, null, 'Store', 140, 2, 70, 2],
    [1, 0, 'West', null, null, 'Web', 90, 1, 90, 1],
    [1, 1, 'West', null, null, null, 230, 3, '76.666667', 2],
    [2, 0, 'Central', 'Riyadh', null, 'Store', 10, 1, 10, 1],
    [2, 0, 'Central', 'Riyadh', null, 'Web', 60, 3, 20, 2],
    [2, 1, 'Central', 'Riyadh', null, null, 70, 4, '17.5', 2],
    [2, 0, 'Central', 'Kharj', null, 'Store', 0, 2, 0, 1],
    [2, 0, 'Central', 'Kharj', null, 'Web', null, 1, null, 0],
    [2, 1, 'Central', 'Kharj', null, null, 0, 3, 0, 1],
    [3, 0, 'Central', 'Kharj', 'Market', 'Store', 0, 2, 0, 1],
    [3, 0, 'Central', 'Kharj', 'Market', 'Web', null, 1, null, 0],
    [3, 1, 'Central', 'Kharj', 'Market', null, 0, 3, 0, 1],
  ],
};

function footer(html: string) {
  const foot = html.match(/<tfoot\b.*?<\/tfoot>/s)?.[0] ?? '';
  return Array.from(foot.matchAll(/<td\b.*?<\/td>/gs), ([cell]) => cell.replace(/<[^>]+>/g, '').trim());
}

test('levels select the saved metric, keep its source totals and start folded', () => {
  const html = render(grouped, levels);
  expect(html).toContain('<select');
  expect(html).toMatch(/<option[^>]+selected=""[^>]*>Buyers<\/option>/);
  expect(html).toContain('aria-expanded="false"');
  expect(html).toContain('Central');
  expect(html).not.toContain('Riyadh');
  expect(footer(html)).toEqual(['3', '3', '4']);
  expect(html).not.toContain(t('money.riyal'));
});

test('the native picker stacks its label on narrow cards and sizes to its options on wide cards', () => {
  const buyers = 'المشترون المميّزون';
  const measures = levels.pivot_levels?.measures.map(m => m.fn === 'distinct' ? { ...m, as: buyers } : m) ?? [];
  const data = { ...grouped, columns: [...grouped.columns.slice(0, -1), buyers] };
  const html = render(data, { ...levels, y: [buyers], pivot_levels: { children: ['City', 'Branch'], measures } });
  const [picker = '', layout = ''] = html.match(/<label\b[^>]*class="([^"]*)".*?<\/label>/s) ?? [];
  expect(picker).toContain(t('pivotScreen.metric'));
  expect(layout.split(' ')).toEqual(expect.arrayContaining(['flex-col', '@sm:flex-row', '@xl:w-auto', '@xl:min-w-80']));
  const field = picker.match(/<select\b[^>]*class="([^"]*)"/)?.[1] ?? '';
  expect(field.split(' ')).toEqual(expect.arrayContaining(['min-h-11', 'flex-auto']));
  expect(picker).not.toMatch(/\b(disabled|tabindex|multiple)=/);
  expect(Array.from(picker.matchAll(/<option value="([^"]+)"/g), m => m[1])).toEqual(['Sales', 'Orders', 'Average', buyers]);
});

test('each preset changes the metric, explanation, units and footer together', () => {
  const cases = [
    ['Sales', 'pivotScreen.sum', ['150', '150', '300']],
    ['Orders', 'pivotScreen.count', ['5', '5', '10']],
    ['Average', 'pivotScreen.avg', ['30.00', '37.50', '33.33']],
    ['Buyers', 'pivotScreen.distinct', ['3', '3', '4']],
  ] as const;
  for (const [metric, key, totals] of cases) {
    const html = render(grouped, { ...levels, y: [metric] });
    expect(html).toContain(t('pivotScreen.metric'));
    expect(html).toContain(t(key));
    expect(html).toContain('Channel');
    expect(html.includes(t('money.riyal'))).toBe(levels.money.includes(metric));
    expect(footer(html)).toEqual(totals);
  }
});

test('row and column totals stay independent, including a missing total on a folded row', () => {
  for (const rows of [false, true]) {
    for (const cols of [false, true]) {
      const visual = { ...levels, totals: { rows, cols } };
      const full = render(grouped, visual);
      expect(full.includes('<tfoot')).toBe(cols);
      expect(full.match(/<thead.*?<\/thead>/s)?.[0].includes(t('pivotGrid.total'))).toBe(rows);
      const partial = render({ ...grouped, rows: grouped.rows.slice(0, -1) }, visual);
      expect(partial.includes(t('pivotGrid.noTotals'))).toBe(rows);
      expect(partial.match(/<thead.*?<\/thead>/s)?.[0]).not.toContain(t('pivotGrid.total'));
      expect(footer(partial)).toEqual(cols ? ['3', '3'] : []);
    }
  }
});

test('an invalid or truncated snapshot never falls back to the flat grid or exposes a partial result', () => {
  const first = grouped.rows[0] ?? [];
  const cases: [QueryResult, MessageKey][] = [
    [{ ...grouped, truncated: true }, 'pivot.cut'],
    [{ ...grouped, rows: [...grouped.rows, first] }, 'pivotScreen.duplicate'],
    [{ ...grouped, columns: grouped.columns.slice().reverse() }, 'pivotScreen.shape'],
    [{ ...grouped, rows: [first.slice(1)] }, 'pivotScreen.shape'],
  ];
  for (const [data, key] of cases) {
    const html = render(data, levels);
    expect(html).toContain('role="alert"');
    expect(html).toContain(t(key));
    expect(html).not.toContain('<table');
    expect(html).not.toContain('Central');
    expect(html).not.toContain('<select');
  }
  const empty = render({ ...grouped, rows: [] }, levels);
  expect(empty).toContain('role="status"');
  expect(empty).toContain(t('pivotScreen.empty'));
});

function tree(data: QueryResult, visual: VisualConfig, metric?: string) {
  const source = computePivotSource(data, visual, metric);
  if (!source.ok) throw new Error(source.problem);
  return source.tree;
}

test('changing the metric retains full paths and reads averages and distinct counts from their own columns', () => {
  const original = structuredClone(grouped);
  const buyers = tree(grouped, levels);
  const average = tree(grouped, levels, 'Average');
  const city = buyers.root.children[0]?.children[0];
  expect(city).toMatchObject({ cells: ['1', '2'], total: '2' });
  expect(average.root.children[0]?.children[0]).toMatchObject({ key: city?.key, total: '17.5' });
  expect(average.root.children[0]?.total).toBe('11.666667');
  expect(average.root.total).toBe('33.333333');
  expect(tree(grouped, levels, 'Sales').root.total).toBe('300');
  expect(tree(grouped, levels, 'Orders').root.total).toBe('10');
  expect(grouped).toEqual(original);
});

test('the third level keeps a cancelled sale separate from a missing amount and zero known buyers', () => {
  const market = (metric: string) => tree(grouped, levels, metric).root.children[0]?.children[1]?.children[0];
  expect(market('Sales')).toMatchObject({ cells: ['0', null], total: '0' });
  expect(market('Average')).toMatchObject({ cells: ['0', null], total: '0' });
  expect(market('Orders')).toMatchObject({ cells: ['2', '1'], total: '3' });
  expect(market('Buyers')).toMatchObject({ cells: ['1', '0'], total: '1' });
});

const single: VisualConfig = {
  ...levels, y: ['Sales'], money: ['Sales'],
  pivot_levels: { children: ['City'], measures: [{ as: 'Sales', fn: 'sum' }] },
  table_columns: [
    { name: 'Region', label: 'Area', hidden: false, values: { north: 'Coast', south: 'Coast' } },
    { name: 'Channel', hidden: false, values: { all: 'Shop' } },
  ],
};
const twoLevels: QueryResult = {
  columns: ['__level', '__all', 'Region', 'City', 'Channel', 'Sales'],
  rows: [
    [0, 0, null, null, null, '18446744073709551615.01'],
    [0, 1, null, null, null, '18446744073709551615.01'],
    [1, 1, 'north', null, null, null],
    [2, 0, 'north', null, 'all', 0],
    [2, 1, 'north', null, null, null],
    [1, 1, 'south', null, null, -35],
    [2, 1, 'south', null, null, -35],
  ],
  truncated: false,
};

test('a single measure needs no picker, display aliases never merge paths or stand in for NULL and all', () => {
  const html = render(twoLevels, single);
  expect(html).not.toContain('<select');
  expect(html).toContain('Area');
  expect(html).toContain(t('pivotScreen.sum'));
  const { root, channels, hasTotals } = tree(twoLevels, single);
  expect(hasTotals).toBe(true);
  expect(channels).toEqual([{ id: null, label: null }, { id: 'all', label: 'Shop' }]);
  expect(root.total).toBe('18446744073709551615.01');
  expect(root.children).toHaveLength(2);
  const [north, south] = root.children;
  expect(north?.children[0]).toMatchObject({
    path: [{ id: 'north', label: 'Coast' }, { id: null, label: null }], cells: [null, '0'], total: null,
  });
  expect(south?.children[0]?.key).not.toBe(north?.children[0]?.key);
});

test('the control flags and padding are explicit and never inferred from missing labels', () => {
  for (const row of [
    [0, 2, null, null, null, 1], [0, false, null, null, null, 1],
    ['0', 1, null, null, null, 1], [0.5, 1, null, null, null, 1],
    [-1, 0, null, null, null, 1], [3, 0, null, null, null, 1],
    [1, 0, 'A', 'City', null, 1], [0, 1, 'A', null, null, 1],
    [1, 1, 'A', null, 'all', 1], [0, 1, null, null, null, 1, 2],
    [0, 1, null, null, null, '1e2'],
  ]) {
    expect(computePivotSource({ ...twoLevels, rows: [row] }, single).ok).toBe(false);
  }
});

test('rejects invalid siblings, aliases, defaults and stale settings before offering any measure', () => {
  const bad = (value: number | string | null, index: number) => {
    const row = [...(grouped.rows[0] ?? [])];
    row[index] = value;
    expect(computePivotSource({ ...grouped, rows: [row] }, levels).ok).toBe(false);
  };
  bad('invalid', 6);
  bad(-1, 7);
  bad(0.5, 9);
  bad(null, 9);
  bad('18446744073709551616', 9);
  expect(computePivotSource(grouped, levels, 'missing').ok).toBe(false);
  expect(computePivotSource(grouped, { ...levels, y: ['Sales', 'Orders'] }).ok).toBe(false);
  expect(computePivotSource(grouped, { ...levels, y: ['missing'] }, 'Orders').ok).toBe(false);
  expect(computePivotSource(grouped, { ...levels, click: 'auto' }).ok).toBe(false);
  expect(computePivotSource(twoLevels, { ...single, money: ['Sales', 'Average'] }).ok).toBe(false);
  expect(computePivotSource(grouped, { ...levels, money: ['Orders'] }).ok).toBe(false);
  for (const x of ['Name\nArea', 'A'.repeat(65)]) {
    const data = { ...twoLevels, columns: twoLevels.columns.map(name => name === 'Region' ? x : name) };
    expect(computePivotSource(data, { ...single, x }).ok).toBe(false);
  }
  const collision = { ...twoLevels, columns: ['__level', '__all', 'SALES', 'City', 'Channel', 'Sales'] };
  expect(computePivotSource(collision, { ...single, x: 'SALES' }).ok).toBe(false);
});

test('enforces the path and channel limits before displaying any totals', () => {
  const rows = Array.from({ length: 500 }, (_, i) => [2, 0, 'A', String(i), 'Web', 1]);
  const cols = Array.from({ length: 25 }, (_, i) => [1, 0, 'A', null, String(i), 1]);
  for (const overflow of [rows, cols]) {
    expect(computePivotSource({ ...twoLevels, rows: overflow.slice(1) }, single).ok).toBe(true);
    const html = render({ ...twoLevels, rows: overflow }, single);
    expect(html).toContain(t('pivotScreen.limit'));
    expect(html).not.toContain('<table');
  }
});

test('the pivot card handles pending, empty, successful and failed runs without disclosing a refused snapshot', async () => {
  const widget: CardFace = { id: 1, title: 'Totals', width: 12, height: 3, chart_type: 'pivot', visual_config: levels };
  const client = new QueryClient();
  const observer = new QueryObserver<QueryResult>(client, { queryKey: ['pivot'], enabled: false });
  const query = observer.getCurrentQuery();
  const card = () => {
    observer.updateResult();
    return <CardBody widget={widget} run={observer.getCurrentResult()} actions={{ onClearFilters: () => undefined }} />;
  };
  expect(renderToStaticMarkup(card())).toContain('aria-busy="true"');
  query.setState({ status: 'success', data: { ...grouped, rows: [] } });
  expect(renderToStaticMarkup(card())).toContain(t('filters.clear'));
  query.setState({ status: 'success', data: grouped });
  const stream = await renderToReadableStream(card());
  await stream.allReady;
  const html = await new Response(stream).text();
  expect(footer(html)).toEqual(['3', '3', '4']);
  query.setState({ status: 'error', error: new ApiError(504, 'query_timeout') });
  const failed = renderToStaticMarkup(card());
  expect(failed).toContain(t('action.retry'));
  expect(failed).not.toContain('Central');
  query.setState({ status: 'error', error: new ApiError(403, 'forbidden') });
  const denied = renderToStaticMarkup(card());
  expect(denied).toContain(t('widget.forbidden'));
  expect(denied).not.toContain(t('action.retry'));
  expect(denied).not.toContain('Central');
  expect(denied).not.toContain('Buyers');
  expect(denied).not.toContain('<table');
  client.clear();
});
