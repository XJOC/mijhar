import { useState, type FormEvent } from 'react';

import type { DashboardFilter, FilterValues } from '../../api/types';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { useSubjectText } from '../questions/words';
import { FilterField } from './FilterField';
import { isListFilter } from './filters';
import { PeriodChip } from './PeriodChip';
import { findPeriod } from './period';
import type { FilterOwner } from './useFilterValues';
import { ValueListFilter } from './ValueListFilter';

interface FilterBarProps {
  /** Whose filters these are, where a list filter reads its values. */
  owner: FilterOwner;
  filters: DashboardFilter[];
  /** The values in the URL, which the widgets run with. */
  applied: FilterValues;
  onApply: (values: FilterValues) => void;
}

function sameValues(a: FilterValues, b: FilterValues, filters: DashboardFilter[]): boolean {
  return filters.every((filter) => (a[filter.name] ?? []).join('\u0000') === (b[filter.name] ?? []).join('\u0000'));
}

/**
 * Edits a draft of the filter values; only "apply" hands them on, so typing
 * does not run every widget on each key press. A list filter applies from its
 * own panel instead, together with whatever the draft already holds, so the
 * bar's remount on the new link does not drop what was typed.
 */
export function FilterBar({ owner, filters, applied, onApply }: FilterBarProps) {
  const words = useSubjectText();
  const [draft, setDraft] = useState(applied);
  const changed = !sameValues(draft, applied, filters);
  // Two paired date filters show as one chip, first in the bar, and apply at once.
  const period = findPeriod(filters);
  const inPeriod = (filter: DashboardFilter) => period !== null && (filter === period.from || filter === period.to);
  const hasTyped = filters.some((filter) => !isListFilter(filter) && !inPeriod(filter));

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onApply(draft);
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-label={words('filters.title')}
      noValidate
      className="mt-4.5 mb-3.5 flex flex-wrap items-center gap-2 max-phone:gap-1.5"
    >
      {period !== null && (
        <PeriodChip
          from={applied[period.from.name]?.[0]}
          to={applied[period.to.name]?.[0]}
          onApply={(from, to) =>
            onApply({ ...draft, [period.from.name]: from === '' ? [] : [from], [period.to.name]: to === '' ? [] : [to] })
          }
        />
      )}
      {filters
        .filter((filter) => !inPeriod(filter))
        .map((filter) =>
        isListFilter(filter) ? (
          <ValueListFilter
            key={filter.name}
            owner={owner}
            filter={filter}
            value={draft[filter.name] ?? []}
            onApply={(value) => onApply({ ...draft, [filter.name]: value })}
          />
        ) : (
          <FilterField
            key={filter.name}
            filter={filter}
            value={draft[filter.name] ?? []}
            onChange={(value) => setDraft((current) => ({ ...current, [filter.name]: value }))}
          />
        ),
      )}
      {hasTyped && (
        <Button type="submit" variant={changed ? 'primary' : 'secondary'} disabled={!changed}>
          {t('filters.apply')}
        </Button>
      )}
    </form>
  );
}
