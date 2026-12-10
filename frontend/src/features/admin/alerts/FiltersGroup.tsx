import type { DashboardFilter, FilterValues } from '../../../api/types';
import { Icon } from '../../../components/icons';
import { t } from '../../../i18n';
import { FilterValuesEditor } from '../../mail/FilterValuesEditor';
import { underWithToday, type AlertDraft } from './alertDraft';
import { Group, Hint } from './GroupShell';

interface FiltersGroupProps {
  filters: readonly DashboardFilter[];
  draft: AlertDraft;
  today: string;
  onChange: (filters: FilterValues) => void;
}

/**
 * "قيم الفلاتر": the values the alert counts with, always, whatever the person who opens the dashboard has
 * chosen (The Same-Filters Rule). A date takes a relative value; the hint says that a window ends yesterday.
 */
export function FiltersGroup({ filters, draft, today, onChange }: FiltersGroupProps) {
  const hasDate = filters.some((filter) => filter.kind === 'date');
  return (
    <Group title={t('alert.group_filters')}>
      {filters.length === 0 ? (
        <Hint>{t('alert.no_filters')}</Hint>
      ) : (
        <FilterValuesEditor filters={filters} values={draft.filters} today={today} onChange={onChange} />
      )}
      {hasDate && <Hint>{t('alert.hint_complete_days')}</Hint>}
      {filters.length > 0 && <Hint>{t('alert.hint_same_filters')}</Hint>}
      {underWithToday(draft.op, draft.filters) && (
        <p role="status" className="flex items-start gap-2 rounded-md border border-warn/60 bg-warn/10 px-3 py-2 text-label text-ink-2 text-pretty">
          <Icon name="warn" size={16} className="mt-0.5 text-warn" />
          {t('alert.warn_below_today')}
        </p>
      )}
    </Group>
  );
}
