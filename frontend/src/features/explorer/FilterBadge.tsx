import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import type { TableState } from './tableState';

interface FilterBadgeProps {
  filter: NonNullable<TableState['filter']>;
  onRemove: () => void;
}

/** The filter a relation jump applied, which no other control on the page shows. */
export function FilterBadge({ filter, onRemove }: FilterBadgeProps) {
  return (
    <div className="flex h-field w-fit flex-wrap items-center gap-2 rounded-md border border-seam bg-panel ps-2.75 pe-1 text-control">
      <span>
        {t('explorer.filtered_by')} <bdi className="font-mono text-figure text-ink-2">{filter.column}</bdi> ={' '}
        <bdi className="font-mono text-figure">{filter.value}</bdi>
      </span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={t('explorer.remove_filter')}
        title={t('explorer.remove_filter')}
        className="grid size-option place-items-center rounded-sm text-muted hover:bg-panel-2 hover:text-ink"
      >
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
