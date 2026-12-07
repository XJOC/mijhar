import { useState, type FormEvent } from 'react';

import type { DashboardFilter, FilterValues } from '../../api/types';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { FilterField } from './FilterField';

interface FilterBarProps {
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
 * does not run every widget on each key press.
 */
export function FilterBar({ filters, applied, onApply }: FilterBarProps) {
  const [draft, setDraft] = useState(applied);
  const changed = !sameValues(draft, applied, filters);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onApply(draft);
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-label={t('filters.title')}
      noValidate
      className="mt-4.5 mb-3.5 flex flex-wrap items-center gap-2 max-phone:gap-1.5"
    >
      {filters.map((filter) => (
        <FilterField
          key={filter.name}
          filter={filter}
          value={draft[filter.name] ?? []}
          onChange={(value) => setDraft((current) => ({ ...current, [filter.name]: value }))}
        />
      ))}
      <Button type="submit" variant={changed ? 'primary' : 'secondary'} disabled={!changed}>
        {t('filters.apply')}
      </Button>
    </form>
  );
}
