import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { DashboardFilter, QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { CardContext, DrillContext } from '../drillContext';
import { PivotChart } from './PivotChart';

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
