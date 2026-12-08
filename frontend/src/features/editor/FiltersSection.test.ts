import { describe, expect, it } from 'vitest';

import { EMPTY_FILTER, type FilterDraft } from './filterInput';
import { previewLeads } from './FiltersSection';

const QUERY: FilterDraft = { ...EMPTY_FILTER, source: 'query', queryProjectId: 3, querySql: 'SELECT 1' };

describe('which button is primary', () => {
  it('leads with the preview before any preview, after an edit, and after a failure', () => {
    expect(previewLeads(QUERY, null, false)).toBe(true);
    expect(previewLeads(QUERY, 'SELECT 2', false)).toBe(true);
    expect(previewLeads(QUERY, 'SELECT 1', true)).toBe(true);
  });

  it('leaves it to save once the preview matches the SQL, and for filters with no query', () => {
    expect(previewLeads(QUERY, 'SELECT 1', false)).toBe(false);
    expect(previewLeads({ ...QUERY, source: 'fixed' }, null, false)).toBe(false);
    expect(previewLeads(undefined, null, false)).toBe(false);
  });
});
