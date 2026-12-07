import type { Dashboard, DashboardUpdate, Layout } from '../../api/types';
import type { MessageKey } from '../../i18n';

export const LAYOUTS: readonly Layout[] = ['seamed', 'spaced'];

export const LAYOUT_LABEL: Record<Layout, MessageKey> = {
  seamed: 'layout.seamed',
  spaced: 'layout.spaced',
};

/** The words for a card's height in rows (PROJECT_PLAN.md section 9). */
export const HEIGHT_LABEL: Record<number, MessageKey> = {
  1: 'widgets.height_small',
  2: 'widgets.height_medium',
  3: 'widgets.height_large',
};

export function toLayout(value: string): Layout | undefined {
  return LAYOUTS.find((layout) => layout === value);
}

/** PUT replaces the whole dashboard, so everything but the layout goes back as saved. */
export function toLayoutUpdate(dashboard: Dashboard, layout: Layout): DashboardUpdate {
  return { title: dashboard.title, description: dashboard.description, layout, filters: dashboard.filters };
}
