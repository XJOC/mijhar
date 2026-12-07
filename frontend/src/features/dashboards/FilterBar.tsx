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

/**
 * Edits a draft of the filter values; only "apply" hands them on, so typing
 * does not run every widget on each key press.
 */
export function FilterBar({ filters, applied, onApply }: FilterBarProps) {
  const [draft, setDraft] = useState(applied);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onApply(draft);
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-label={t('filters.title')}
      noValidate
      className="flex flex-wrap items-end gap-4 rounded border border-border bg-surface-raised p-4"
    >
      {filters.map((filter) => (
        <div key={filter.name} className="min-w-48">
          <FilterField
            filter={filter}
            value={draft[filter.name] ?? []}
            onChange={(value) => setDraft((current) => ({ ...current, [filter.name]: value }))}
          />
        </div>
      ))}
      <Button type="submit" variant="primary">
        {t('filters.apply')}
      </Button>
    </form>
  );
}
