import type { DashboardFilter, FilterValues } from '../../api/types';
import { FilterField } from '../dashboards/FilterField';
import { DateValueEditor } from './DateValueEditor';

interface FilterValuesEditorProps {
  filters: readonly DashboardFilter[];
  values: FilterValues;
  onChange: (values: FilterValues) => void;
  /** Today where the server counts days (see `todayIn`). */
  today: string;
}

/**
 * The values an alert (or a scheduled report) runs its card with: the dashboard's own filter fields for
 * every kind except dates, which take a relative value so they move with the days.
 */
export function FilterValuesEditor({ filters, values, onChange, today }: FilterValuesEditorProps) {
  return (
    <div className="flex flex-wrap items-start gap-x-2 gap-y-3">
      {filters.map((filter) => {
        const set = (value: string[]) => onChange({ ...values, [filter.name]: value });
        return filter.kind === 'date' ? (
          <div key={filter.name} className="w-full">
            <DateValueEditor label={filter.label} value={values[filter.name] ?? []} today={today} onChange={set} />
          </div>
        ) : (
          <FilterField key={filter.name} filter={filter} value={values[filter.name] ?? []} onChange={set} />
        );
      })}
    </div>
  );
}
