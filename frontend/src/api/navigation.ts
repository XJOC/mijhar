import type { ChartType, Layout, TextCardType } from './types';

/** One card of a dashboard's outline: its width and height on the grid, and its type. */
export type OutlineCard = [width: number, height: number, chartType: ChartType | TextCardType];

/** GET /me/recent: newest first, 8 at most, and what the user may no longer open is left out. */
export type RecentView =
  | { kind: 'dashboard'; id: number; title: string; project_id: number; folder_id: number; viewed_at: string }
  | { kind: 'table'; project_id: number; table: string; viewed_at: string };

/** GET /settings and the reply of PUT /admin/settings: choices that are the organization's. */
export interface Settings {
  board_layout: Layout;
}

/** PUT /admin/settings */
export type SettingsUpdate = Settings;
