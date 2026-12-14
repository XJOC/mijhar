import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';

import { t } from '../../../i18n';
import { HBarChart } from './HBarChart';
import { ResultChart } from './ResultChart';

afterEach(() => vi.unstubAllGlobals());

test.each([
  { values: [Number.MAX_SAFE_INTEGER, 2, -Number.MAX_SAFE_INTEGER], total: '2' },
  { values: ['9007199254740992', 1], total: '9,007,199,254,740,993' },
  { values: ['9007199254740993.20', '-9007199254740992.10'], total: '1.10' },
])('both bar footers display the exact sum $total', ({ values, total }) => {
  vi.stubGlobal('document', { documentElement: { dataset: {} } });
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '#888888', direction: 'rtl' }));
  const rows = values.map((value, index) => [String(index), value]);
  const result = { columns: ['city', 'n'], rows, truncated: false };
  const visual = { x: 'city', y: ['n'], money: [] };
  const list = <ResultChart result={result} visual={visual} type="bar" label="n" cols={2} rows={2} />;
  const horizontal = <HBarChart result={result} visual={visual} title="n" rows={2} />;
  for (const chart of [list, horizontal]) {
    const [body, footer] = renderToStaticMarkup(chart).split(t('chart.total'));
    if (total === '1.10') {
      expect(body).toContain('9,007,199,254,740,993.20');
      expect(body).toContain('−9,007,199,254,740,992.10');
    }
    expect(footer).toContain(`>${total}<`);
  }
});

test('a crowded pie keeps the total, distinct large slices and the combined share in its accessible markup', () => {
  vi.stubGlobal('document', { documentElement: { dataset: {} } });
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '#888888', direction: 'rtl' }));
  const rows = [...Array.from({ length: 12 }, (_, i) => [String(i), 1]), ['x', 2], ['y', 3], ['tail', 983]];
  const result = { columns: ['city', 'n'], rows, truncated: false };
  const html = renderToStaticMarkup(
    <ResultChart result={result} visual={{ x: 'city', y: ['n'], money: [] }} type="pie" label="cities" cols={12} rows={2} />,
  );
  expect(html).toContain('1,000');
  expect(html).toContain('tail');
  expect(html).toContain('98.3%');
  expect(html).toContain(t('chart.other'));
  expect(html).toContain('0.5%');
});

test('automatic pie amounts and percentages use counts even when identifiers come first', () => {
  vi.stubGlobal('document', { documentElement: { dataset: {} } });
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '#888888', direction: 'rtl' }));
  const result = { columns: ['id', 'city', 'count'], rows: [[800, 'East', 3], [900, 'West', 9]], truncated: false };
  const html = renderToStaticMarkup(
    <ResultChart result={result} visual={{ x: 'city', y: [], money: [] }} type="pie" label="cities" cols={12} rows={2} />,
  );
  expect(html).toContain('>12<');
  expect(html).toContain('25.0%');
  expect(html).toContain('75.0%');
  expect(html).not.toContain('1,700');
});
