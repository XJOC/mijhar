import type { Dashboard, DashboardUpdate, NewDashboard } from '../../../api/types';
import { filtersToSend } from '../../dashboards/filters';

export interface DashboardForm {
  title: string;
  description: string;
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
    filters: filtersToSend(current.filters),
  };
}
