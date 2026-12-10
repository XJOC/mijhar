import type { BuilderCondition, FilterRangeCondition } from '../../api/builder';
import type { DashboardFilter } from '../../api/types';
import { t } from '../../i18n';
import { useSubjectText } from '../questions/words';
import type { ColumnKind } from './columnKind';
import { Field, FullSegmented, RadioRow, SELECT_CLASS } from './Options';
import { Id } from './ui';

/** The dashboard filters a column of this kind can read: text and number filters for those, date filters for dates. */
export function filtersFor(kind: ColumnKind, filters: readonly DashboardFilter[]): DashboardFilter[] {
  if (kind === 'text' || kind === 'number') {
    return filters.filter((filter) => filter.kind === 'text' || filter.kind === 'number');
  }
  return kind === 'date' ? filters.filter((filter) => filter.kind === 'date') : [];
}

interface Props {
  kind: ColumnKind;
  filters: readonly DashboardFilter[];
  condition: BuilderCondition;
  onChange: (next: BuilderCondition) => void;
}

function FilterChoice({ filter, checked, onPick }: { filter: DashboardFilter; checked: boolean; onPick: () => void }) {
  const words = useSubjectText();
  return (
    <RadioRow
      name="dashboard-filter"
      checked={checked}
      onChange={onPick}
      title={filter.label}
      note={
        <>
          {words('builder.filter_of_dashboard')} <Id>{filter.name}</Id>
        </>
      }
    />
  );
}

function RangeSelect({ label, value, filters, onChange }: { label: string; value: string | null | undefined; filters: readonly DashboardFilter[]; onChange: (name: string | null) => void }) {
  return (
    <Field label={label}>
      {(id) => (
        <select id={id} value={value ?? ''} onChange={(event) => onChange(event.target.value === '' ? null : event.target.value)} className={SELECT_CLASS}>
          <option value="">{t('builder.filter_none')}</option>
          {filters.map((filter) => (
            <option key={filter.name} value={filter.name}>
              {filter.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** A date condition reads the "من" and "إلى" pair of the dashboard, or one filter that picks a month. */
function DateSource({ filters, condition, onChange }: Omit<Props, 'kind'>) {
  const month = condition.op === 'filter_month';
  const range: FilterRangeCondition =
    condition.op === 'filter_range' ? condition : { column: condition.column, op: 'filter_range', from: null, to: null };
  return (
    <>
      <FullSegmented
        label={t('builder.filter_date_mode')}
        value={month ? 'month' : 'range'}
        options={[
          { value: 'range', label: t('builder.filter_range') },
          { value: 'month', label: t('builder.filter_month') },
        ]}
        onChange={(mode) =>
          onChange(mode === 'month' ? { column: condition.column, op: 'filter_month', filter: filters[0]?.name ?? '' } : range)
        }
      />
      {month ? (
        filters.map((filter) => (
          <FilterChoice key={filter.name} filter={filter} checked={condition.op === 'filter_month' && condition.filter === filter.name} onPick={() => onChange({ column: condition.column, op: 'filter_month', filter: filter.name })} />
        ))
      ) : (
        <>
          <RangeSelect label={t('builder.from')} value={range.from} filters={filters} onChange={(from) => onChange({ ...range, from })} />
          <RangeSelect label={t('builder.to')} value={range.to} filters={filters} onChange={(to) => onChange({ ...range, to })} />
        </>
      )}
    </>
  );
}

/** "من فلتر اللوحة": the condition takes the viewer's pick, and is skipped when the viewer picks nothing. */
export function FilterSource({ kind, filters, condition, onChange }: Props) {
  const usable = filtersFor(kind, filters);
  return (
    <>
      {kind === 'date' ? (
        <DateSource filters={usable} condition={condition} onChange={onChange} />
      ) : (
        usable.map((filter) => (
          <FilterChoice
            key={filter.name}
            filter={filter}
            checked={condition.op === 'filter' && condition.filter === filter.name}
            onPick={() => onChange({ column: condition.column, op: 'filter', filter: filter.name })}
          />
        ))
      )}
      <p className="px-3 pt-1 text-label text-muted text-pretty">{t('builder.filter_skipped')}</p>
    </>
  );
}
