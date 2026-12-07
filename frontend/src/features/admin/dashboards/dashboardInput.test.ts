import { describe, expect, it } from 'vitest';

import type { Dashboard } from '../../../api/types';
import { EMPTY_DASHBOARD, toDashboardUpdate, toNewDashboard, validateDashboard } from './dashboardInput';

describe('validateDashboard', () => {
  it('requires a title and leaves the description optional', () => {
    expect(validateDashboard({ title: ' ', description: 'x' })).toEqual({ title: 'form.required' });
    expect(validateDashboard({ ...EMPTY_DASHBOARD, title: 'المبيعات' })).toEqual({});
  });
});

describe('toNewDashboard', () => {
  it('trims the text and starts seamed, without filters', () => {
    expect(toNewDashboard(3, { title: ' المبيعات ', description: ' شهري ' })).toEqual({
      folder_id: 3,
      title: 'المبيعات',
      description: 'شهري',
      layout: 'seamed',
      filters: [],
    });
  });
});

describe('toDashboardUpdate', () => {
  it('keeps the saved layout and filters', () => {
    const current: Dashboard = {
      id: 1,
      folder_id: 3,
      title: 'old',
      description: '',
      layout: 'spaced',
      filters: [{ name: 'city', label: 'المدينة', kind: 'text', multiple: true, allowed_values: ['A'] }],
    };
    expect(toDashboardUpdate(current, { title: 'new', description: 'd' })).toEqual({
      title: 'new',
      description: 'd',
      layout: 'spaced',
      filters: current.filters,
    });
  });
});
