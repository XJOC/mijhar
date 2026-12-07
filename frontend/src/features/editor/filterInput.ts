import type { Dashboard, DashboardFilter, DashboardUpdate, FilterKind } from '../../api/types';
import type { MessageKey } from '../../i18n';
import { isBlank } from '../admin/validate';

/** One filter as the form holds it: allowed values are typed one per line. */
export interface FilterDraft {
  name: string;
  label: string;
  kind: FilterKind;
  multiple: boolean;
  allowedText: string;
}

export const FILTER_KINDS: readonly FilterKind[] = ['text', 'number', 'date'];

export const EMPTY_FILTER: FilterDraft = { name: '', label: '', kind: 'text', multiple: false, allowedText: '' };

export function toDrafts(filters: readonly DashboardFilter[]): FilterDraft[] {
  return filters.map((filter) => ({
    name: filter.name,
    label: filter.label,
    kind: filter.kind,
    multiple: filter.multiple,
    allowedText: filter.allowed_values.join('\n'),
  }));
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
      allowed_values: allowedValues(draft.allowedText),
    };
  });
}

/** PUT replaces the whole dashboard, so the title, description and layout go back unchanged. */
export function toFiltersUpdate(dashboard: Dashboard, drafts: readonly FilterDraft[]): DashboardUpdate {
  return { title: dashboard.title, description: dashboard.description, layout: dashboard.layout, filters: toFilters(drafts) };
}
