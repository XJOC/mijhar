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
  it('trims the text and starts without filters', () => {
    expect(toNewDashboard(3, { title: ' المبيعات ', description: ' شهري ' })).toEqual({
      folder_id: 3,
      title: 'المبيعات',
      description: 'شهري',
      filters: [],
    });
  });
});

describe('toDashboardUpdate', () => {
  it('keeps the saved folder and filters', () => {
    const current: Dashboard = {
      id: 1,
      folder_id: 3,
      title: 'old',
      description: '',
      filters: [{ name: 'city', label: 'المدينة', kind: 'text', multiple: true, allowed_values: ['A'] }],
    };
    expect(toDashboardUpdate(current, { title: 'new', description: 'd' })).toEqual({
      folder_id: 3,
      title: 'new',
      description: 'd',
      filters: current.filters,
    });
  });
});
