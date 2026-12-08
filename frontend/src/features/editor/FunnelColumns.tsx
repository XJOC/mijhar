import { t } from '../../i18n';
import { AxisSelect, ColumnChecks, HINT } from './columnControls';
import { valueColumns, xColumns } from './previewInput';
import type { TypeColumnsProps } from './typeColumns';

/** The step column and the value column; the query's order is the funnel's order. */
export function FunnelColumns({ visual, result, label, onVisual }: TypeColumnsProps) {
  return (
    <>
      <AxisSelect title="editor.steps" value={visual.x} options={xColumns(result.columns, visual)} label={label} onChange={(x) => onVisual({ ...visual, x })} />
      <ColumnChecks legend="editor.value_column" single options={valueColumns(result, visual.y)} picked={visual.y} label={label} onToggle={(column) => onVisual({ ...visual, y: [column] })}>
        <p className={HINT}>{t('editor.funnel_hint')}</p>
      </ColumnChecks>
    </>
  );
}
