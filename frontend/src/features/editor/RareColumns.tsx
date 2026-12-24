import type { ReactNode } from 'react';

import type { BuilderDef } from '../../api/builder';
import type { QueryResult } from '../../api/types';
import { t, type MessageKey } from '../../i18n';
import { Amounts, AxisSelect, ColumnChecks, HINT } from './columnControls';
import { BetterField } from './fieldControls';
import { PivotEditor } from './PivotEditor';
import { valueColumns, xColumns } from './previewInput';
import type { RareType } from './rareAxes';
import type { TypeColumnsProps } from './typeColumns';

const FIRST: Record<RareType, MessageKey> = {
  pivot: 'rare.row', map: 'rare.region', waterfall: 'editor.steps', sankey: 'rare.source',
};

function Check({ name, checked, onChange }: { name: MessageKey; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex min-h-option cursor-pointer items-center gap-2 text-control text-ink-2">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {t(name)}
    </label>
  );
}

type RareColumnsProps = Omit<TypeColumnsProps, 'result'> & {
  type: RareType;
  builder?: BuilderDef | null;
  /** null before a preview ran, when `pending` stands where the column choices go. */
  result: QueryResult | null;
  pending?: ReactNode;
};

export function RareColumns({ builder, result, pending, ...props }: RareColumnsProps) {
  const flat = result === null ? pending : <FlatColumns {...props} result={result} />;
  if (props.type !== 'pivot') return flat;
  return (
    <PivotEditor builder={builder} visual={props.visual} onVisual={props.onVisual}>
      {flat}
    </PivotEditor>
  );
}

function FlatColumns({ type, visual, result, label, onVisual }: TypeColumnsProps & { type: RareType }) {
  const other = type === 'pivot' ? visual.col_col : visual.target;
  const totals = visual.totals ?? { rows: true, cols: true };
  const numeric = valueColumns(result, visual.y);
  return (
    <>
      <AxisSelect title={FIRST[type]} value={visual.x} options={xColumns(result.columns, visual)} label={label} onChange={(x) => onVisual({ ...visual, x })} />
      {(type === 'pivot' || type === 'sankey') && (
        <AxisSelect
          title={type === 'pivot' ? 'rare.col' : 'rare.target'}
          value={other ?? null}
          options={xColumns(result.columns, { ...visual, x: other ?? null })}
          label={label}
          onChange={(next) => onVisual(type === 'pivot' ? { ...visual, col_col: next ?? undefined } : { ...visual, target: next ?? undefined })}
        />
      )}
      <ColumnChecks legend="editor.value_column" single options={numeric} picked={visual.y} label={label} onToggle={(column) => onVisual({ ...visual, y: [column] })} />
      {type === 'pivot' && (
        <>
          <Check name="rare.row_sum" checked={totals.rows} onChange={(rows) => onVisual({ ...visual, totals: { ...totals, rows } })} />
          <Check name="rare.col_sum" checked={totals.cols} onChange={(cols) => onVisual({ ...visual, totals: { ...totals, cols } })} />
          <p className={HINT}>{t('rare.sum_note')}</p>
        </>
      )}
      {type === 'waterfall' && (
        <>
          <Check name="rare.first" checked={visual.first_is_total ?? true} onChange={(first) => onVisual({ ...visual, first_is_total: first })} />
          <Check name="rare.end" checked={visual.end_total ?? true} onChange={(end) => onVisual({ ...visual, end_total: end })} />
          <BetterField value={visual.better ?? 'up'} onChange={(better) => onVisual({ ...visual, better })} />
        </>
      )}
      {type === 'map' && <p className={HINT}>{t('rare.map_note')}</p>}
      <Amounts result={result} visual={visual} label={label} onVisual={onVisual} />
    </>
  );
}
