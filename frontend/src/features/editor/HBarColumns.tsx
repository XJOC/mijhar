import { t } from '../../i18n';
import { Amounts, AxisSelect, ColumnChecks, HINT } from './columnControls';
import { valueColumns, xColumns } from './previewInput';
import { toggleSeries } from './typeConfig';
import type { TypeColumnsProps } from './typeColumns';

// The palette has five slots, so five series at most.
const MAX_VALUE_COLUMNS = 5;

/** The label column and up to five value columns; the order is the query's. */
export function HBarColumns({ visual, result, label, onVisual }: TypeColumnsProps) {
  const options = valueColumns(result, visual.y);
  return (
    <>
      <AxisSelect title="editor.labels" value={visual.x} options={xColumns(result.columns, visual)} label={label} onChange={(x) => onVisual({ ...visual, x })} />
      <ColumnChecks legend="widgets.axis_y" max={MAX_VALUE_COLUMNS} options={options} picked={visual.y} label={label} onToggle={(column, on) => onVisual(toggleSeries('hbar', options, visual, column, on))}>
        <p className={HINT}>{t('editor.hbar_hint')}</p>
      </ColumnChecks>
      <Amounts result={result} visual={visual} label={label} onVisual={onVisual} />
    </>
  );
}
