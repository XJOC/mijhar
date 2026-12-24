import { useState, type FormEvent } from 'react';

import type { DashboardFilter, FilterValues } from '../../api/types';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { useSubjectText } from '../questions/words';
import { FilterField } from './FilterField';
import { isListFilter } from './filters';
import { LinkedFields } from './LinkedFields';
import type { LinkedFilters } from './useLinkedFilters';
import { PeriodChip } from './PeriodChip';
import { findPeriod } from './period';
import type { FilterOwner } from './useFilterValues';
import { ValueListFilter } from './ValueListFilter';

interface FilterBarProps {
  /** Whose filters these are, where a list filter reads its values. */
  owner: FilterOwner;
  filters: DashboardFilter[];
  linked?: LinkedFilters;
  /** Board fields use the current input, including a selection still being checked. */
  applied: FilterValues;
  onApply: (values: FilterValues) => void;
}

function sameValues(a: FilterValues, b: FilterValues, filters: DashboardFilter[]): boolean {
  return filters.every((filter) => (a[filter.name] ?? []).join('\u0000') === (b[filter.name] ?? []).join('\u0000'));
}

function singleChoice(filter: DashboardFilter) {
  return !filter.multiple && filter.allowed_values.length > 0;
}

// Keep controls mounted across immediate selections so keyboard focus stays on the field.
// A tab change keeps the draft, while Back and Forward restore the address's values.
function useDraft({ filters, applied, onApply, linked }: FilterBarProps) {
  const [base, setBase] = useState(applied);
  const [local, setDraft] = useState(applied);
  const draft = linked ? linked.draft ?? applied : local;
  if (!sameValues(base, applied, filters)) {
    setBase(applied);
    setDraft(applied);
  }
  const changed = linked ? linked.draft !== undefined : !sameValues(draft, applied, filters);

  function change(filter: DashboardFilter, value: string[]) {
    const next = { ...draft, [filter.name]: value };
    // A single selection must not submit an unfinished field alongside it.
    if (singleChoice(filter) && !changed) {
      onApply(next);
    } else if (linked) {
      if (sameValues(next, applied, filters)) linked.cancel();
      else linked.change(next);
    } else {
      setDraft(next);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (changed && !linked?.status.problem) {
      onApply(draft);
    }
  }

  return { draft, changed, change, handleSubmit };
}

interface FilterActionsProps {
  canBatch: boolean;
  changed: boolean;
  filtered: boolean;
  onClear: () => void;
  linked?: LinkedFilters;
}

function FilterActions({ canBatch, changed, filtered, onClear, linked }: FilterActionsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 max-phone:w-full max-phone:justify-end" hidden={!changed && !filtered}>
      {canBatch && (
        <Button type="submit" variant="primary" className={linked ? 'min-h-11' : undefined} hidden={!changed} disabled={!changed || Boolean(linked?.status.problem)}>
          {t('filters.apply')}
        </Button>
      )}
      {linked && changed && <Button onClick={linked.cancel} className="min-h-11">{t('action.cancel')}</Button>}
      {filtered && (
        <button
          type="button"
          className={`h-field rounded-sm px-2 text-control font-medium text-accent-text hover:bg-panel-2 ${linked ? 'min-h-11' : ''}`}
          onClick={(event) => {
            event.currentTarget.form?.querySelector<HTMLElement>('input, select, button')?.focus();
            onClear();
          }}
        >
          {t('filters.clear')}
        </button>
      )}
    </div>
  );
}

export function FilterBar(props: FilterBarProps) {
  const { owner, filters, applied, onApply, linked } = props;
  const words = useSubjectText();
  const { draft, changed, change, handleSubmit } = useDraft(props);
  // Two paired date filters show as one chip, first in the bar, and apply at once.
  const period = findPeriod(filters);
  const inPeriod = (filter: DashboardFilter) => period !== null && (filter === period.from || filter === period.to);
  const fields = filters.filter((filter) => !inPeriod(filter) && filter !== linked?.pair.parent && filter !== linked?.pair.child);
  const canBatch = fields.some((filter) => !isListFilter(filter) && !singleChoice(filter));
  const select = linked?.draft ? linked.change : onApply;
  const filtered = filters.some((filter) => applied[filter.name]?.length);

  return (
    <form
      onSubmit={handleSubmit}
      aria-label={words('filters.title')}
      noValidate
      className="mt-4 mb-3 flex min-w-0 max-w-full flex-wrap items-center gap-2 max-phone:gap-1.5 max-phone:[&>label]:basis-auto max-phone:[&>label>span]:truncate"
    >
      {linked && <LinkedFields linked={linked} />}
      {period !== null && (
        <PeriodChip
          from={draft[period.from.name]?.[0]}
          to={draft[period.to.name]?.[0]}
          onApply={(from, to) =>
            select({ ...draft, [period.from.name]: from === '' ? [] : [from], [period.to.name]: to === '' ? [] : [to] })
          }
        />
      )}
      {fields.map((filter) =>
        isListFilter(filter) ? (
          <ValueListFilter
            key={filter.name}
            owner={owner}
            filter={filter}
            value={draft[filter.name] ?? []}
            onApply={(value) => select({ ...draft, [filter.name]: value })}
          />
        ) : (
          <FilterField
            key={filter.multiple && filter.allowed_values.length === 0 ? JSON.stringify([filter.name, applied[filter.name]]) : filter.name}
            filter={filter}
            value={draft[filter.name] ?? []}
            onChange={(value) => change(filter, value)}
          />
        ),
      )}
      {(canBatch || filtered) && (
        <FilterActions linked={linked} canBatch={canBatch} changed={changed} filtered={filtered} onClear={() => onApply({})} />
      )}
    </form>
  );
}
