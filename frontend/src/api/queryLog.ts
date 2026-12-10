// GET /admin/query-logs, /admin/query-logs/groups and /admin/query-logs/:id/around ("البحث
// والهوية والسجل" in PROJECT_PLAN.md section 8). Change the plan first, then this file.
// `project` in all of them is the database a query ran on.

import { apiGet } from './client';
import type { ChartType, TextCardType } from './types';

export type LogPeriod = '24h' | '7d' | '30d' | '90d';
export type QueryStatus = 'ok' | 'error' | 'timeout' | 'blocked' | 'truncated';
export type QuerySource = 'dashboard' | 'explorer' | 'editor' | 'export' | 'drill' | 'public' | 'schedule' | 'alert' | 'question';

/** The query string of all three lists. The period is 7 days when absent. */
export interface LogFilters {
  period?: LogPeriod;
  /** Statuses and sources are comma lists. */
  status?: string;
  source?: string;
  /** 0 asks for the runs of deleted users, which public links, schedules and alerts are not. */
  user?: number;
  project?: number;
  /** A group's key. */
  group?: string;
}

/** What only the run list takes; the groups refuse these. */
export interface LogPageParams extends LogFilters {
  /** Newest first, or longest first. */
  sort?: 'time' | 'duration';
  /** The `next_cursor` of the page before, with the same filters and sort. */
  cursor?: string;
  /** 50, at most 200. */
  limit?: number;
}

export interface LogDatabase {
  id: number;
  name: string;
  query_timeout_ms: number;
}

export interface LogCard {
  id: number;
  title: string;
  chart_type: ChartType | TextCardType;
  dashboard_id: number;
  dashboard_title: string;
  folder_name: string;
  updated_at: string;
}

/** Times are UTC, "YYYY-MM-DD HH:MM:SS". */
export interface LogRun {
  id: number;
  created_at: string;
  status: QueryStatus;
  /** Translated through `errors.<code>`; never shown as it is. */
  error_code: string | null;
  source: QuerySource;
  duration_ms: number;
  row_count: number;
  /** Null for a deleted user, and for a public link, a schedule or an alert: `source` tells them apart. */
  user: { id: number; name: string; email: string } | null;
  project: LogDatabase;
  /** Null for a run with no card, and for one whose card is gone. */
  card: LogCard | null;
}

export interface LogPage {
  runs: LogRun[];
  /** On all pages. */
  total: number;
  /** Null on the last page. */
  next_cursor: string | null;
}

/** One tick of a run strip. */
export type RunTick = [id: number, created_at: string, status: QueryStatus, duration_ms: number];

/** What is wrong with a group, in the order the server checks the rules. */
export type Attention = 'failing' | 'timeout' | 'errors' | 'slow' | 'cut';

/**
 * Keys: "w<widget id>" for a card; "explorer:<database id>", "export:<…>", "editor:<…>" and "question:<…>"
 * (a saved question run from its own page) for runs without a card; "deleted:<…>" for the rest without a card: runs whose card was deleted, and the
 * queries that fill filter lists.
 */
export type LogGroup = LogFigures & ({ source: null; card: LogCard } | { source: 'dashboard' | 'explorer' | 'editor' | 'export' | 'question'; card: null });

interface LogFigures {
  key: string;
  /** A card's database as it is now; its timeout scales the strip and the slow rule. */
  project: LogDatabase;
  runs: number;
  /** Errors, timeouts and blocked. */
  failed: number;
  /** Failed runs that did not time out. */
  errors: number;
  timeouts: number;
  truncated: number;
  /** Of the runs that gave a result, whole or cut. Null when none did. */
  avg_ok_ms: number | null;
  max_ms: number;
  /** People, not counting deleted ones. */
  users: number;
  /** Runs of each source and error code the group has. */
  sources: Partial<Record<QuerySource, number>>;
  error_codes: Record<string, number>;
  last_run_at: string;
  last_ok_at: string | null;
  last_failure_at: string | null;
  last_timeout_at: string | null;
  /** Failed runs since the last success. */
  streak: number;
  streak_started_at: string | null;
  state: Attention | null;
  /** The last 40 runs, oldest first. */
  strip: RunTick[];
  /** Whether any run has a status the filter asks for. The figures ignore that filter. */
  matches_status: boolean;
}

export interface LogGroups {
  /** Those the status filter keeps first; then those with a state, worst first; then by runs. At most 500. */
  groups: LogGroup[];
  facets: LogFacets;
}

/** Runs of each value of each filter, under the other filters. */
export interface LogFacets {
  status: Record<QueryStatus, number>;
  source: Record<QuerySource, number>;
  /** Only people with runs, most first; the deleted users last, with id 0 and no name. */
  user: { id: number; name: string | null; email: string | null; runs: number }[];
  project: { id: number; name: string; runs: number }[];
}

export interface LogAround {
  /** The group of the run. */
  key: string;
  run: LogRun;
  /** Up to 40 runs of the group, oldest first, the run among them. */
  strip: RunTick[];
}

/** The query string of a log request: what is absent or empty is left out. */
export function logQuery(params: LogPageParams): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.set(name, String(value));
    }
  }
  const text = search.toString();
  return text === '' ? '' : `?${text}`;
}

export const logKeys = {
  /** Every log request, so one refresh reaches all that are on screen. */
  all: ['admin', 'query-logs'] as const,
  groups: (filters: LogFilters) => ['admin', 'query-logs', 'groups', filters] as const,
  runs: (params: LogPageParams) => ['admin', 'query-logs', 'runs', params] as const,
  around: (id: number) => ['admin', 'query-logs', 'around', id] as const,
};

export function fetchLogGroups(filters: LogFilters, signal?: AbortSignal): Promise<LogGroups> {
  return apiGet<LogGroups>(`/admin/query-logs/groups${logQuery(filters)}`, signal);
}

export function fetchLogRuns(params: LogPageParams, signal?: AbortSignal): Promise<LogPage> {
  return apiGet<LogPage>(`/admin/query-logs${logQuery(params)}`, signal);
}

export function fetchLogAround(id: number, signal?: AbortSignal): Promise<LogAround> {
  return apiGet<LogAround>(`/admin/query-logs/${String(id)}/around`, signal);
}
