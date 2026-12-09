import type { Dashboard, DashboardFilter, DashboardUpdate, FilterKind } from '../../api/types';
import type { MessageKey } from '../../i18n';
import { isBlank } from '../admin/validate';

/** Where the viewer's values come from: typed by them, a fixed list, or a query. */
export type ValuesSource = 'typed' | 'fixed' | 'query';

export const VALUES_SOURCES: readonly ValuesSource[] = ['typed', 'fixed', 'query'];

/**
 * One filter as the form holds it: allowed values are typed one per line. The
 * fields of the sources not chosen are kept, so switching back loses nothing,
 * but only the chosen source is sent.
 */
export interface FilterDraft {
  name: string;
  label: string;
  kind: FilterKind;
  multiple: boolean;
  source: ValuesSource;
  allowedText: string;
  queryProjectId: number | null;
  querySql: string;
}

export const FILTER_KINDS: readonly FilterKind[] = ['text', 'number', 'date'];

export const EMPTY_FILTER: FilterDraft = {
  name: '',
  label: '',
  kind: 'text',
  multiple: false,
  source: 'typed',
  allowedText: '',
  queryProjectId: null,
  querySql: '',
};

function sourceOf(filter: DashboardFilter): ValuesSource {
  if (filter.values_query !== undefined && filter.values_query !== null) {
    return 'query';
  }
  return filter.allowed_values.length > 0 ? 'fixed' : 'typed';
}

export function toDrafts(filters: readonly DashboardFilter[]): FilterDraft[] {
  return filters.map((filter) => ({
    name: filter.name,
    label: filter.label,
    kind: filter.kind,
    multiple: filter.multiple,
    source: sourceOf(filter),
    allowedText: filter.allowed_values.join('\n'),
    queryProjectId: filter.values_query?.project_id ?? null,
    querySql: filter.values_query?.sql ?? '',
  }));
}

/** Switches the source; a new query starts on the dashboard's project unless the filter already had one. */
export function withSource(draft: FilterDraft, source: ValuesSource, defaultProjectId: number | null): FilterDraft {
  const project = source === 'query' ? (draft.queryProjectId ?? defaultProjectId) : draft.queryProjectId;
  return { ...draft, source, queryProjectId: project };
}

/**
 * The server's rule (`names_are_valid`): every name is non-blank and no two
 * are equal. The template trims `{{ name }}`, so names are compared trimmed.
 * One entry per draft, undefined when the name is fine.
 */
export function validateFilterNames(drafts: readonly FilterDraft[]): (MessageKey | undefined)[] {
  const seen = new Set<string>();
  return drafts.map((draft) => {
    const name = draft.name.trim();
    if (isBlank(name)) {
      return 'form.required';
    }
    if (seen.has(name)) {
      return 'filters.name_taken';
    }
    seen.add(name);
    return undefined;
  });
}

function allowedValues(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/**
 * The server refuses a filter with both lists, so only the chosen source is
 * sent, and a typed filter sends neither. A filter that never had a query has
 * no `values_query` key at all, as before.
 */
function sourceFields(draft: FilterDraft): Pick<DashboardFilter, 'allowed_values' | 'values_query'> {
  if (draft.source === 'query' && draft.queryProjectId !== null) {
    return { allowed_values: [], values_query: { project_id: draft.queryProjectId, sql: draft.querySql.trim() } };
  }
  return { allowed_values: draft.source === 'fixed' ? allowedValues(draft.allowedText) : [] };
}

/** A blank label falls back to the name, so the viewer never sees an unnamed filter. */
export function toFilters(drafts: readonly FilterDraft[]): DashboardFilter[] {
  return drafts.map((draft) => {
    const name = draft.name.trim();
    const label = draft.label.trim();
    return {
      name,
      label: label === '' ? name : label,
      kind: draft.kind,
      multiple: draft.multiple,
      ...sourceFields(draft),
    };
  });
}

/**
 * The server's rule for a query: its SQL is not blank and its project exists.
 * One entry per draft, undefined when the source is fine.
 */
export function validateValuesSource(drafts: readonly FilterDraft[]): (MessageKey | undefined)[] {
  return drafts.map((draft) => {
    if (draft.source !== 'query') {
      return undefined;
    }
    if (isBlank(draft.querySql)) {
      return 'filters.values_sql_required';
    }
    return draft.queryProjectId === null ? 'filters.values_project_required' : undefined;
  });
}

/** PUT replaces the whole dashboard, so the folder, title and description go back unchanged. */
export function toFiltersUpdate(dashboard: Dashboard, drafts: readonly FilterDraft[]): DashboardUpdate {
  return { folder_id: dashboard.folder_id, title: dashboard.title, description: dashboard.description, filters: toFilters(drafts) };
}
