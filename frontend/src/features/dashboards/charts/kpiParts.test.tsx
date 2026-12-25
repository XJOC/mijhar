import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';

import { t } from '../../../i18n';
import { KpiCard } from './KpiCard';

const html = renderToStaticMarkup(<KpiCard result={{ columns: ['current_value', 'previous_value'], rows: [[110, 100]], truncated: false }} visual={{ x: null, y: [], money: [] }} />);

test('several numbers of a row stand under their names, all in the size the longest of them allows', () => {
  const visual = { x: null, y: ['sales', 'n'], money: ['sales'], table_columns: [{ name: 'sales', label: 'Sales', hidden: false }] };
  const several = renderToStaticMarkup(<KpiCard result={{ columns: ['sales', 'n'], rows: [['7744821.69', 41]], truncated: false }} visual={visual} />);
  expect([...several.matchAll(/<dt[^>]*>([^<]*)</g)].map(([, name]) => name)).toEqual(['Sales', 'n']);
  const sizes = [...several.matchAll(/style="font-size:([^"]*)"/g)].map(([, size]) => size);
  expect(sizes).toHaveLength(2);
  expect(new Set(sizes).size).toBe(1);
});

test('the figure follows its title and is not pushed to the foot of its card', () => {
  expect(html).not.toContain('mt-auto');
});

test('"than" and its amount move to the next line together, and so does the change', () => {
  expect(html).toContain(`<span class="whitespace-nowrap">${t('kpi.than')} <span`);
  expect(html).toMatch(/whitespace-nowrap text-(up|down)/);
});
