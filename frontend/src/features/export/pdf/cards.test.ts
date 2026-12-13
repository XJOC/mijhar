import { expect, test } from 'vitest';

import { printsTable } from './cards';

test('single-card PDFs paginate the same source tables that dashboard PDFs preview', () => {
  for (const type of ['table', 'pivot', 'map', 'waterfall', 'sankey'] as const) {
    expect(printsTable(type)).toBe(true);
  }
  for (const type of ['line', 'area', 'bar', 'kpi', 'combo', 'funnel', 'hbar', 'progress', 'gauge', 'pie'] as const) {
    expect(printsTable(type)).toBe(false);
  }
});
