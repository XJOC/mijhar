import type { DashboardFilter, FilterValues } from '../../../api/types';
import { t } from '../../../i18n';
import { findPeriod } from '../../dashboards/period';
import { FilterValuesEditor } from '../../mail/FilterValuesEditor';
import { Group, Hint } from '../alerts/GroupShell';
import { PeriodField } from './PeriodField';

interface FiltersGroupProps {
  filters: readonly DashboardFilter[];
  values: FilterValues;
  today: string;
  nextSend: { day: Date; words: string } | null;
  onChange: (values: FilterValues) => void;
}

/** "قيم الفلاتر": the period over the dashboard's two dates, then each other filter. Saved with the report. */
export function ReportFiltersGroup({ filters, values, today, nextSend, onChange }: FiltersGroupProps) {
  const pair = findPeriod(filters);
  const others = filters.filter((filter) => filter.name !== pair?.from.name && filter.name !== pair?.to.name);
  return (
    <Group title={t('alert.group_filters')}>
      {filters.length === 0 && <Hint>{t('report.no_filters')}</Hint>}
      {pair !== null && (
        <PeriodField
          from={values[pair.from.name]?.[0] ?? ''}
          to={values[pair.to.name]?.[0] ?? ''}
          nextSend={nextSend}
          onChange={(from, to) => onChange({ ...values, [pair.from.name]: [from], [pair.to.name]: [to] })}
        />
      )}
      {others.length > 0 && <FilterValuesEditor filters={others} values={values} today={today} onChange={onChange} />}
      {filters.length > 0 && <Hint>{t('report.hint_same_filters')}</Hint>}
    </Group>
  );
}
