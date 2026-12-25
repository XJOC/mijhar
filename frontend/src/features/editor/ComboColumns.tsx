import { useId } from 'react';

import { computeCombo, secondAxisReason } from '../dashboards/charts/combo';
import { t } from '../../i18n';
import { Amounts, AxisSelect, HEADING, HINT, nameFace } from './columnControls';
import { ChoiceSegmented } from './fieldControls';
import { PlotOptions } from './PlotOptions';
import { toggleSeries, setLineKind } from './typeConfig';
import { valueColumns, xColumns } from './previewInput';
import type { TypeColumnsProps } from './typeColumns';

const KINDS = [
  { value: 'bar', label: 'editor.kind_bars' },
  { value: 'line', label: 'editor.kind_line' },
] as const;

// The palette has five slots, so five series at most.
const MAX_VALUE_COLUMNS = 5;

/** "الخط على محور ثانٍ": on by itself when the largest values differ by more than 10 times, and the admin can turn it off. */
function SecondAxis({ checked, reason, onChange }: { checked: boolean; reason: { large: string; small: string } | null; onChange: (on: boolean) => void }) {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="mt-1 flex min-h-option cursor-pointer items-center gap-2.5 text-label">
        <input id={id} type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="size-4 accent-accent" />
        {t('editor.second_axis')}
      </label>
      {reason !== null && checked && (
        <p className={HINT}>
          {t('editor.second_axis_reason').replace('{large}', reason.large).replace('{small}', reason.small)}
        </p>
      )}
    </>
  );
}

/** The x column, one row per value column set to bars or a line, and the line's own axis. */
export function ComboColumns({ visual, result, label, onVisual }: TypeColumnsProps) {
  const options = valueColumns(result, visual.y);
  const lines = visual.lines ?? [];
  const computed = computeCombo(result, visual);
  const automatic = visual.second_axis === undefined;
  const reason = computed.ok && automatic ? secondAxisReason(computed.combo) : null;
  return (
    <>
      <AxisSelect title="widgets.axis_x" value={visual.x} options={xColumns(result.columns, visual)} label={label} onChange={(x) => onVisual({ ...visual, x })} />
      <h2 className={`${HEADING} mt-1.5`}>{t('editor.series')}</h2>
      <ul className="flex flex-col gap-0.5">
        {options.map((column) => {
          const picked = visual.y.includes(column);
          return (
            <li key={column} className="flex min-h-field items-center justify-between gap-2">
              <label className={`flex min-w-0 cursor-pointer items-center gap-2.5 text-control ${nameFace(column, label(column))}`}>
                <input
                  type="checkbox"
                  checked={picked}
                  disabled={!picked && visual.y.length >= MAX_VALUE_COLUMNS}
                  onChange={(event) => onVisual(toggleSeries('combo', options, visual, column, event.target.checked))}
                  className="size-4 accent-accent"
                />
                <span className="truncate">{label(column)}</span>
              </label>
              {picked && (
                <ChoiceSegmented
                  inline
                  label={column}
                  value={lines.includes(column) ? 'line' : 'bar'}
                  options={KINDS}
                  onChange={(kind) => onVisual(setLineKind(visual, column, kind))}
                />
              )}
            </li>
          );
        })}
      </ul>
      <SecondAxis
        checked={visual.second_axis ?? (computed.ok && computed.combo.secondAxis)}
        reason={reason}
        onChange={(on) => onVisual({ ...visual, second_axis: on })}
      />
      <PlotOptions type="combo" visual={visual} result={result} label={label} onVisual={onVisual} />
      <Amounts result={result} visual={visual} label={label} onVisual={onVisual} />
    </>
  );
}
