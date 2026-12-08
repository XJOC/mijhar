import { expect, it } from 'vitest';

import type { ChartType } from '../../api/types';
import { isCompactCard, isKpiLike } from './cardKind';

const KPI_LIKE: readonly ChartType[] = ['kpi', 'progress', 'gauge'];

it('counts the KPI, the progress bar and the gauge as KPI-like, and nothing else', () => {
  const others: readonly ChartType[] = ['line', 'area', 'bar', 'pie', 'table', 'hbar', 'combo', 'funnel'];
  expect(KPI_LIKE.map(isKpiLike)).toEqual([true, true, true]);
  expect(others.map(isKpiLike)).toEqual(others.map(() => false));
  // A text card is not a query card, so it never takes the KPI's rules.
  expect(isKpiLike('text')).toBe(false);
});

it('gives the figure cards and the horizontal bars the compact header, and tables and charts the full one', () => {
  const visual = { x: 'city', y: ['orders'], money: [] };
  for (const type of ['kpi', 'progress', 'gauge', 'hbar'] as const) {
    expect(isCompactCard(type, visual, undefined), type).toBe(true);
  }
  for (const type of ['line', 'area', 'pie', 'table', 'combo', 'funnel'] as const) {
    expect(isCompactCard(type, visual, undefined), type).toBe(false);
  }
});

it('gives a single series of bars the compact header while it may draw as a list', () => {
  expect(isCompactCard('bar', { x: 'city', y: ['orders'], money: [] }, undefined)).toBe(true);
  expect(isCompactCard('bar', { x: 'city', y: ['orders', 'refunds'], money: [] }, undefined)).toBe(false);
});
