import type { LogFilters, LogPeriod, QuerySource, QueryStatus } from '../../../api/queryLog';

// What the page shows lives in its address, so a link brings the same view back.

export type LogTab = 'cards' | 'runs';

export type LogSelection = { kind: 'group'; key: string } | { kind: 'run'; id: number; from: string | null };

export interface LogView {
  tab: LogTab;
  period: LogPeriod;
  status: readonly QueryStatus[];
  source: readonly QuerySource[];
  /** 0 is the deleted users. */
  user: number | null;
  /** The database. */
  project: number | null;
  /** One group's key. */
  card: string | null;
  selection: LogSelection | null;
}

export type LogViewFilters = Pick<LogView, 'period' | 'status' | 'source' | 'user' | 'project' | 'card'>;

export const PERIODS: readonly LogPeriod[] = ['24h', '7d', '30d', '90d'];
export const STATUSES: readonly QueryStatus[] = ['ok', 'truncated', 'error', 'timeout', 'blocked'];
export const SOURCES: readonly QuerySource[] = ['dashboard', 'question', 'explorer', 'editor', 'export', 'drill', 'public', 'schedule', 'alert'];

// A group's key as the server writes it; anything else would be refused.
const GROUP_KEY = /^(w[1-9]\d*|(explorer|export|editor|question|deleted):[1-9]\d*)$/;

function pickMany<T extends string>(raw: string | null, allowed: readonly T[]): T[] {
  const asked = new Set((raw ?? '').split(','));
  return allowed.filter((value) => asked.has(value));
}

function whole(raw: string | null): number | null {
  return raw !== null && /^\d+$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : null;
}

function positive(raw: string | null): number | null {
  const value = whole(raw);
  return value === 0 ? null : value;
}

function groupKey(raw: string | null): string | null {
  return raw !== null && GROUP_KEY.test(raw) ? raw : null;
}

function readSelection(params: URLSearchParams): LogSelection | null {
  const raw = params.get('sel');
  if (raw?.startsWith('r') === true) {
    const id = positive(raw.slice(1));
    return id === null ? null : { kind: 'run', id, from: groupKey(params.get('from')) };
  }
  const key = groupKey(raw);
  return key === null ? null : { kind: 'group', key };
}

export function readView(params: URLSearchParams): LogView {
  return {
    tab: params.get('view') === 'runs' ? 'runs' : 'cards',
    period: PERIODS.find((period) => period === params.get('period')) ?? '7d',
    status: pickMany(params.get('status'), STATUSES),
    source: pickMany(params.get('source'), SOURCES),
    user: whole(params.get('user')),
    project: positive(params.get('project')),
    card: groupKey(params.get('card')),
    selection: readSelection(params),
  };
}

export function writeView(view: LogView): URLSearchParams {
  const params = new URLSearchParams();
  const put = (name: string, value: string | number | null) => {
    if (value !== null && value !== '') {
      params.set(name, String(value));
    }
  };
  const { selection } = view;
  put('view', view.tab === 'cards' ? null : view.tab);
  put('period', view.period === '7d' ? null : view.period);
  put('status', view.status.join(','));
  put('source', view.source.join(','));
  put('user', view.user);
  put('project', view.project);
  put('card', view.card);
  put('sel', selection === null ? null : selection.kind === 'group' ? selection.key : `r${String(selection.id)}`);
  put('from', selection?.kind === 'run' ? selection.from : null);
  return params;
}

/** The filters as the three routes take them. */
export function apiFilters(view: LogViewFilters): LogFilters {
  const filters: LogFilters = { period: view.period };
  if (view.status.length > 0) {
    filters.status = view.status.join(',');
  }
  if (view.source.length > 0) {
    filters.source = view.source.join(',');
  }
  if (view.user !== null) {
    filters.user = view.user;
  }
  if (view.project !== null) {
    filters.project = view.project;
  }
  if (view.card !== null) {
    filters.group = view.card;
  }
  return filters;
}

/** Whether anything but the period narrows the log. */
export function hasFilters(view: LogViewFilters): boolean {
  return view.status.length > 0 || view.source.length > 0 || view.user !== null || view.project !== null || view.card !== null;
}

export const NO_FILTERS = { status: [], source: [], user: null, project: null, card: null } as const satisfies Partial<LogView>;
