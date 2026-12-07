import type { Dashboard, DashboardUpdate, NewDashboard } from '../../../api/types';
import { isBlank, type FieldErrors } from '../validate';

export interface DashboardForm {
  title: string;
  description: string;
}

export const EMPTY_DASHBOARD: DashboardForm = { title: '', description: '' };

export function validateDashboard(form: DashboardForm): FieldErrors<keyof DashboardForm> {
  return isBlank(form.title) ? { title: 'form.required' } : {};
}

/**
 * Filters and the board's shape are edited on the dashboard screen, so a new
 * dashboard starts without filters and seamed, DESIGN.md's default.
 */
export function toNewDashboard(folderId: number, form: DashboardForm): NewDashboard {
  return {
    folder_id: folderId,
    title: form.title.trim(),
    description: form.description.trim(),
    layout: 'seamed',
    filters: [],
  };
}

/** PUT replaces the filters and the layout too, so the saved ones are sent back unchanged. */
export function toDashboardUpdate(current: Dashboard, form: DashboardForm): DashboardUpdate {
  return {
    title: form.title.trim(),
    description: form.description.trim(),
    layout: current.layout,
    filters: current.filters,
  };
}
