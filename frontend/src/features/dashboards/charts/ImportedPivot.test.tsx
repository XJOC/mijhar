import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import type { QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { PivotChart } from './PivotChart';

// Mirror the saved settings and grouped results in tools/metabase-import/tests/rare_charts.rs.
// A missing totals field is the serialized default for Revenue, Orders and older imports.
const axes = { x: 'area', col_col: 'shop', money: [] };
const hidden = { rows: false, cols: false };
const total = t('pivot.total');

function shops(measure: string, a: number, b: number): QueryResult {
  return {
    columns: ['area', 'shop', measure],
    rows: [['N', 'A', a], ['N', 'B', b]],
    truncated: false,
  };
}

function rows(section: string | undefined) {
  if (section === undefined) return null;
  return Array.from(section.matchAll(/<tr\b.*?<\/tr>/gs), ([row]) =>
    Array.from(row.matchAll(/<t[hd]\b.*?<\/t[hd]>/gs), ([cell]) => cell.replace(/<[^>]+>/g, '').trim()),
  );
}

function render(title: string, visual: VisualConfig, result: QueryResult) {
  const html = renderToStaticMarkup(<PivotChart title={title} visual={visual} rows={1} result={result} />);
  expect(html).toContain(`aria-label="${title} · area × shop"`);
  return {
    header: rows(html.match(/<thead\b.*?<\/thead>/s)?.[0]),
    body: rows(html.match(/<tbody\b.*?<\/tbody>/s)?.[0]),
    footer: rows(html.match(/<tfoot\b.*?<\/tfoot>/s)?.[0]),
  };
}

test('Average keeps both MBQL means without summing them to 30', () => {
  const visual = { ...axes, y: ['avg'], totals: hidden };
  expect(render('Average', visual, shops('avg', 10, 20))).toEqual({
    header: [['area', 'shop'], ['A', 'B']],
    body: [['N', '10', '20']],
    footer: null,
  });
});

test('Customers keeps distinct counts without counting the shared buyer twice', () => {
  const visual = { ...axes, y: ['count'], totals: hidden };
  expect(render('Customers', visual, shops('count', 1, 2))).toEqual({
    header: [['area', 'shop'], ['A', 'B']],
    body: [['N', '1', '2']],
    footer: null,
  });
});

test('Revenue shows the sales by shop, row and overall', () => {
  const visual = { ...axes, y: ['sum'] };
  expect(render('Revenue', visual, shops('sum', 10, 60))).toEqual({
    header: [['area', 'shop', total], ['A', 'B']],
    body: [['N', '10', '60', '70']],
    footer: [[total, '10', '60', '70']],
  });
});

test('Orders keeps additive totals even though Customers has the same count alias', () => {
  const visual = { ...axes, y: ['count'] };
  expect(render('Orders', visual, shops('count', 1, 3))).toEqual({
    header: [['area', 'shop', total], ['A', 'B']],
    body: [['N', '1', '3', '4']],
    footer: [[total, '1', '3', '4']],
  });
});

test('Native keeps only the two means without displaying 30 or inferring 17.5', () => {
  const visual = { ...axes, y: ['avg'], totals: hidden };
  expect(render('Native', visual, shops('avg', 10, 20))).toEqual({
    header: [['area', 'shop'], ['A', 'B']],
    body: [['N', '10', '20']],
    footer: null,
  });
});

test('Older saved pivots without totals settings still sum the cells', () => {
  const visual = { ...axes, y: ['avg'] };
  expect(render('Native', visual, shops('avg', 10, 20))).toEqual({
    header: [['area', 'shop', total], ['A', 'B']],
    body: [['N', '10', '20', '30']],
    footer: [[total, '10', '20', '30']],
  });
});
