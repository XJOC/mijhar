import { describe, expect, it } from 'vitest';

import type { Dashboard, DashboardFilter } from '../../api/types';
import { EMPTY_FILTER, toDrafts, toFilters, toFiltersUpdate, validateFilterNames, type FilterDraft } from './filterInput';

function draft(name: string, extra: Partial<FilterDraft> = {}): FilterDraft {
  return { ...EMPTY_FILTER, name, ...extra };
}

describe('validateFilterNames', () => {
  it('accepts distinct names', () => {
    expect(validateFilterNames([draft('city'), draft('from')])).toEqual([undefined, undefined]);
  });

  it('requires a name that is more than spaces', () => {
    expect(validateFilterNames([draft('  ')])).toEqual(['form.required']);
  });

  it('marks the second of two equal names, compared trimmed', () => {
    expect(validateFilterNames([draft('city'), draft(' city ')])).toEqual([undefined, 'filters.name_taken']);
  });

  it('accepts an empty list', () => {
    expect(validateFilterNames([])).toEqual([]);
  });
});

describe('toFilters', () => {
  it('trims, splits allowed values per line and drops blank lines', () => {
    const filters = toFilters([
      draft(' city ', { label: ' City ', multiple: true, allowedText: 'Riyadh\n\n  Jeddah  \n' }),
    ]);
    expect(filters).toEqual([
      { name: 'city', label: 'City', kind: 'text', multiple: true, allowed_values: ['Riyadh', 'Jeddah'] },
    ]);
  });

  it('uses the name when the label is blank', () => {
    expect(toFilters([draft('from', { kind: 'date', label: ' ' })])[0]?.label).toBe('from');
  });

  it('round-trips through drafts', () => {
    const saved: DashboardFilter[] = [
      { name: 'n', label: 'N', kind: 'number', multiple: false, allowed_values: ['1', '2'] },
    ];
    expect(toFilters(toDrafts(saved))).toEqual(saved);
  });
});

describe('toFiltersUpdate', () => {
  it('keeps the title, description and layout as they are', () => {
    const dashboard: Dashboard = { id: 1, folder_id: 2, title: 'Sales', description: 'Daily', layout: 'spaced', filters: [] };
    expect(toFiltersUpdate(dashboard, [draft('city')])).toEqual({
      title: 'Sales',
      description: 'Daily',
      layout: 'spaced',
      filters: [{ name: 'city', label: 'city', kind: 'text', multiple: false, allowed_values: [] }],
    });
  });
});
