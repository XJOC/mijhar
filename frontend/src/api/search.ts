// GET /search/index ("البحث والهوية والسجل" in PROJECT_PLAN.md section 8). Change the plan first,
// then this file.

import type { QueryClient } from '@tanstack/react-query';

import type { ChartType } from './types';

export const SEARCH_INDEX_KEY = ['search', 'index'] as const;

/** After a change to what the index names: the next opening of the search asks again. */
export async function markSearchStale(client: QueryClient): Promise<void> {
  // A request still out may answer from before the change.
  await client.cancelQueries({ queryKey: SEARCH_INDEX_KEY });
  await client.invalidateQueries({ queryKey: SEARCH_INDEX_KEY });
}

/**
 * Every name the signed-in user may find, asked for when the search first opens and filtered in
 * the browser. Names only.
 */
export interface SearchIndex {
  /** The folders of the workspace tree, flat, each project followed by what is in it. */
  folders: SearchFolder[];
  /** By title. */
  dashboards: SearchDashboard[];
  /** Cards that run a query, in the order of their dashboards, then by position; a saved question's are left out. */
  cards: SearchCard[];
  /** The saved questions of the visible folders. */
  questions: SearchQuestion[];
  /** The databases the user browses that are on, by name. */
  databases: SearchDatabase[];
  /** Cards past the first 20,000 were left out. */
  truncated: boolean;
}

/** A folder without a parent is a project. */
export interface SearchFolder {
  id: number;
  parent_id: number | null;
  name: string;
}

export interface SearchDashboard {
  id: number;
  folder_id: number;
  title: string;
}

export interface SearchCard {
  id: number;
  dashboard_id: number;
  title: string;
  chart_type: ChartType;
}

export interface SearchQuestion {
  id: number;
  folder_id: number;
  title: string;
  chart_type: ChartType;
}

/** `tables` is null when the database could not be read, and `tables_unavailable` says the same. */
export type SearchDatabase = { id: number; name: string } & (
  | { tables: SearchTable[]; tables_unavailable: false }
  | { tables: null; tables_unavailable: true }
);

export interface SearchTable {
  name: string;
  /** The server's estimate; null for views. */
  approx_rows: number | null;
}
