import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { CHIP, CHIP_VALUE } from '../dashboards/filterChip';
import { buildRows } from '../dashboards/listRows';
import type { ValueList } from '../dashboards/valueList';
import { ValueFooter } from '../dashboards/ValueFooter';
import { OptionRow } from '../dashboards/ValueRows';
import { PREVIEW_ROWS } from './previewValues';

interface ViewerLookProps {
  label: string;
  multiple: boolean;
  list: ValueList;
}

/**
 * The chip and the first rows of its panel as the viewer gets them, inert:
 * the same row and footer parts the dashboard draws, with real values.
 */
export function ViewerLook({ label, multiple, list }: ViewerLookProps) {
  const { rows } = buildRows(list.options, '', { multiple, allLabel: t('filters.all') });
  return (
    <div inert className="flex flex-col gap-2">
      <span className={`${CHIP} self-start`}>
        <span className="text-muted">{label}</span>
        <span className={CHIP_VALUE}>{t('filters.all')}</span>
        <Icon name="chevronDown" size={16} className="ms-auto text-muted" />
      </span>
      <div className="overflow-hidden rounded-md border border-seam-strong bg-panel">
        <div className="p-1.5">
          {rows.slice(0, PREVIEW_ROWS).map((row, index) => (
            <OptionRow key={row.all === true ? 'all' : row.value} id={`look-${String(index)}`} row={row} multiple={multiple} selected={false} active={false} onPick={() => undefined} />
          ))}
        </div>
        <ValueFooter list={list} matches={null} fetchedAt={null} />
      </div>
    </div>
  );
}
