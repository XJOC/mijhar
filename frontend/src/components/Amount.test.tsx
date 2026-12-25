import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { KpiCard } from '../features/dashboards/charts/KpiCard';
import { t } from '../i18n';
import { DataTable } from './DataTable';
import { Amount } from './Amount';

const symbol = `role="img" aria-label="${t('money.riyal')}"`;

test('an amount puts the symbol first in a left-to-right run, before the minus sign', () => {
  const html = renderToStaticMarkup(<Amount>{'−1,500'}</Amount>);
  expect(html.startsWith('<span dir="ltr"')).toBe(true);
  expect(html.indexOf(symbol)).toBeLessThan(html.indexOf('−1,500'));
  // Sized and coloured by the figure beside it.
  expect(html).toContain('h-[0.66em]');
  expect(html).toContain('fill-current');
});

test('a table shows the symbol only on numbers of an amount column', () => {
  const result = {
    columns: ['order_id', 'total', 'city'],
    rows: [
      [17, '1500.50', 'Riyadh'],
      [18, null, 'Jeddah'],
    ],
    truncated: false,
  };
  const html = renderToStaticMarkup(<DataTable result={result} money={['total', 'order_id', 'city']} />);
  expect(html.split(symbol)).toHaveLength(2);
  expect(html).toContain('1,500.50');
  expect(renderToStaticMarkup(<DataTable result={result} />)).not.toContain(symbol);
});

test('a KPI in an amount column shows the symbol on the value and the previous value', () => {
  const result = { columns: ['current_value', 'previous_value'], rows: [[125000, 100000]], truncated: false };
  const html = renderToStaticMarkup(<KpiCard result={result} visual={{ x: null, y: [], money: ['current_value'] }} />);
  expect(html.split(symbol)).toHaveLength(3);
  expect(html).toContain('125,000');
  expect(renderToStaticMarkup(<KpiCard result={result} visual={{ x: null, y: [], money: [] }} />)).not.toContain(symbol);
});
