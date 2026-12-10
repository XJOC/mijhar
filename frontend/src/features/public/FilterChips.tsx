import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import type { FrozenFilter } from './frozenFilters';

/** 28px chips that read as facts, not controls: no chevron, no hover (docs/design/share.md, "Frozen filters"). */
export function FilterChips({ filters, locked = false }: { filters: readonly FrozenFilter[]; locked?: boolean }) {
  return filters.map((filter) => (
    <span key={`${filter.label}:${filter.value}`} className="inline-flex h-option max-w-full items-center gap-1.5 rounded-sm border border-seam bg-panel px-2.5 text-label text-ink">
      {locked && <Icon name="lock" size={14} className="text-muted" />}
      <span className="text-muted">{filter.label}</span>
      <span className="truncate">{filter.value}</span>
    </span>
  ));
}

/** The line under a public page's title: whose filters these are, and the filters themselves. */
export function FrozenFiltersLine({ filters }: { filters: readonly FrozenFilter[] }) {
  if (filters.length === 0) {
    return null;
  }
  return (
    <div role="group" aria-label={t('public.filters_label')} className="mt-4.5 mb-3.5 flex flex-wrap items-center gap-2">
      <span className="text-label text-muted">{t('public.filters_note')}</span>
      <FilterChips filters={filters} locked />
    </div>
  );
}
