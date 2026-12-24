import type { Dashboard, DashboardFilter, DashboardUpdate, FilterKind } from '../../api/types';
import type { MessageKey } from '../../i18n';
import { isBlank } from '../admin/validate';
import { filtersToSend, isListFilter, splitValues } from '../dashboards/filters';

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
  /** The name of the date filter that ends the period this one starts; blank for none. */
  rangeTo: string;
  /** Dashboard only. Keep even a broken reference until it is explicitly cleared. */
  dependsOn?: string;
  /**
   * The saved filter, set on one a builder may not change or delete: it goes back as it was saved, whatever the
   * form would make of it.
   */
  kept?: DashboardFilter;
  /** Imported defaults belong to the saved variable and its values source. */
  initial?: DashboardFilter;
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
  rangeTo: '',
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
    rangeTo: filter.range_to ?? '',
    ...(filter.depends_on === undefined ? {} : { dependsOn: filter.depends_on }),
    ...(filter.default_values?.length ? { initial: filter } : {}),
  }));
}

/** A values query on a database the person does not use: they are told it exists, and are not sent its SQL. */
export function queryUnread(filter: DashboardFilter | undefined): boolean {
  return filter !== undefined && isListFilter(filter) && filter.values_query?.sql === undefined;
}

/**
 * For someone who is not the admin: the saved filters that are not theirs to change. All of them while the server
 * says so, and one whose query was not sent, because they do not use its database.
 */
export function holdDrafts(drafts: readonly FilterDraft[], saved: readonly DashboardFilter[], locked: boolean): FilterDraft[] {
  return drafts.map((draft, index) => {
    const filter = saved[index];
    return filter !== undefined && (locked || queryUnread(filter)) ? { ...draft, kept: filter } : draft;
  });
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
    // A kept filter is the saved one, which nothing here can fix.
    if (draft.kept === undefined && isBlank(name)) {
      return 'form.required';
    }
    if (draft.kept === undefined && seen.has(name)) {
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

/** Only a date filter has a `range_to`, and a blank one is none. */
function ends(draft: FilterDraft): string {
  return draft.kind === 'date' ? draft.rangeTo.trim() : '';
}

function rangeField(draft: FilterDraft): Pick<DashboardFilter, 'range_to'> {
  const to = ends(draft);
  return to === '' ? {} : { range_to: to };
}

/** What a chip of two dates can hold: one plain date, with no list of values to pick from. */
function isHalf(draft: FilterDraft): boolean {
  return draft.kind === 'date' && !draft.multiple && draft.source === 'typed' && draft.name.trim() !== '';
}

/**
 * The names the filter at `index` may end its period with: the other date
 * filters that take one typed value. The dashboard has one period, so no
 * choice is offered while another filter holds it, or when this filter is the
 * end of that period.
 */
export function rangeChoices(drafts: readonly FilterDraft[], index: number): string[] {
  const own = drafts[index];
  if (own === undefined || !isHalf(own)) {
    return [];
  }
  const others = drafts.filter((_, at) => at !== index);
  const taken = ends(own) === '' && others.some((other) => ends(other) !== '');
  const isEnd = others.some((other) => ends(other) === own.name.trim());
  if (taken || isEnd) {
    return [];
  }
  return others.filter((other) => isHalf(other) && ends(other) === '').map((other) => other.name.trim());
}

/**
 * The server's rule for a period (`pairing_is_valid`): the end is another date
 * filter of the dashboard, both halves take one typed value, the end pairs
 * with nothing, and only one pair exists. One entry per draft.
 */
export function validateRange(drafts: readonly FilterDraft[]): (MessageKey | undefined)[] {
  let pairs = 0;
  return drafts.map((draft) => {
    const to = ends(draft);
    if (to === '') {
      return undefined;
    }
    pairs += 1;
    const end = drafts.find((other) => other !== draft && other.name.trim() === to);
    const fits = end !== undefined && isHalf(draft) && isHalf(end) && ends(end) === '';
    return draft.kept !== undefined || (fits && pairs === 1) ? undefined : 'filters.range_invalid';
  });
}

function keepDefaults(draft: FilterDraft, next: DashboardFilter) {
  const original = draft.initial;
  const defaults = original?.default_values;
  if (!original || !defaults?.length || original.name !== next.name || original.kind !== next.kind) return;
  if (sourceOf(original) !== draft.source || (!next.multiple && defaults.length > 1)) return;
  if (draft.source === 'typed' && next.multiple && defaults.some((value) => splitValues(value)[0] !== value)) return;
  if (next.allowed_values.length && !defaults.every((value) => next.allowed_values.includes(value))) return;
  if (original.values_query?.project_id !== next.values_query?.project_id || original.values_query?.sql !== next.values_query?.sql) return;
  next.default_values = defaults;
}

/** A blank label falls back to the name, so the viewer never sees an unnamed filter. */
export function toFilters(drafts: readonly FilterDraft[]): DashboardFilter[] {
  return drafts.map((draft) => {
    if (draft.kept !== undefined) {
      return draft.kept;
    }
    const name = draft.name.trim();
    const label = draft.label.trim();
    const next: DashboardFilter = {
      name,
      label: label === '' ? name : label,
      kind: draft.kind,
      multiple: draft.multiple,
      ...sourceFields(draft),
      ...rangeField(draft),
      ...(draft.dependsOn === undefined ? {} : { depends_on: draft.dependsOn }),
    };
    keepDefaults(draft, next);
    return next;
  });
}

/**
 * The server's rule for a query: its SQL is not blank and its project exists.
 * One entry per draft, undefined when the source is fine.
 */
export function validateValuesSource(drafts: readonly FilterDraft[]): (MessageKey | undefined)[] {
  return drafts.map((draft) => {
    if (draft.source !== 'query' || draft.kept !== undefined) {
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
  return { folder_id: dashboard.folder_id, title: dashboard.title, description: dashboard.description, filters: filtersToSend(toFilters(drafts)) };
}
