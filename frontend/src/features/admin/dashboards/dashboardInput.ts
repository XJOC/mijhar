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

/** Filters are edited on the dashboard screen, so a new dashboard starts without any. */
export function toNewDashboard(folderId: number, form: DashboardForm): NewDashboard {
  return {
    folder_id: folderId,
    title: form.title.trim(),
    description: form.description.trim(),
    filters: [],
  };
}

/** PUT replaces the filters and the folder too, so the saved ones are sent back unchanged. */
export function toDashboardUpdate(current: Dashboard, form: DashboardForm): DashboardUpdate {
  return {
    folder_id: current.folder_id,
    title: form.title.trim(),
    description: form.description.trim(),
    filters: current.filters,
  };
}
