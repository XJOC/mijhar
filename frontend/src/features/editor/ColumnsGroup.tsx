import { useId, type ReactNode } from 'react';

import type { ChartType, QueryResult, VisualConfig } from '../../api/types';
import { t, type MessageKey } from '../../i18n';
import { needsAxes, toggleMoney, toggleY, valueColumns, xColumns } from './previewInput';

interface ColumnsGroupProps {
  type: ChartType;
  visual: VisualConfig;
  /** The last successful preview; null before one ran. */
  result: QueryResult | null;
  onVisual: (visual: VisualConfig) => void;
}

const HEADING = 'text-label font-medium text-ink-2';
const HINT = 'text-label-small text-muted';
/** A select inside the settings column, on the ground colour (DESIGN.md, Card editor). */
export const SETTINGS_SELECT =
  'h-9 w-full rounded-md border border-seam bg-bg px-2.5 text-control text-ink transition-colors duration-150 ease-standard hover:border-seam-strong';

/** The group's frame: a seam below, live so a screen reader hears the lists change after a run. */
function Group({ children }: { children: ReactNode }) {
  return (
    <section aria-live="polite" className="flex flex-col gap-2 border-b border-seam px-4 pt-2.5 pb-3">
      {children}
    </section>
  );
}

/**
 * The columns the card draws, by type (DESIGN.md, Card editor): axes for the
 * plotted types, labels and one value for a pie, a one-line rule for KPI and
 * table. Before the first run there are no columns to choose from, and the
 * saved choices stay as they are.
 */
export function ColumnsGroup({ type, visual, result, onVisual }: ColumnsGroupProps) {
  if (result === null) {
    return (
      <Group>
        <h2 className={HEADING}>{t('editor.columns')}</h2>
        <p className={HINT}>{t('editor.columns_need_run')}</p>
      </Group>
    );
  }
  const label = (column: string) => (result.columns.includes(column) ? column : `${column} ${t('widgets.column_missing')}`);
  const yOptions = valueColumns(result, visual.y);
  const moneyOptions = valueColumns(result, visual.money);
  const amounts = (
    <ColumnChecks
      legend="widgets.money"
      options={moneyOptions}
      picked={visual.money}
      label={label}
      onToggle={(column, on) => onVisual(toggleMoney(moneyOptions, visual, column, on))}
    >
      <p className={HINT}>{t('widgets.money_hint')}</p>
    </ColumnChecks>
  );
  if (!needsAxes(type)) {
    return (
      <Group>
        <h2 className={HEADING}>{t('editor.columns')}</h2>
        <p className={HINT}>{type === 'kpi' ? t('kpi.columns') : t('editor.table_rule')}</p>
        {amounts}
      </Group>
    );
  }
  const pie = type === 'pie';
  return (
    <Group>
      <AxisSelect
        title={pie ? 'editor.labels' : 'widgets.axis_x'}
        value={visual.x}
        options={xColumns(result.columns, visual)}
        label={label}
        onChange={(x) => onVisual({ ...visual, x })}
      />
      <ColumnChecks
        legend={pie ? 'editor.value_column' : 'widgets.axis_y'}
        single={pie}
        options={yOptions}
        picked={visual.y}
        label={label}
        onToggle={(column, on) => onVisual(pie ? { ...visual, y: [column] } : toggleY(yOptions, visual, column, on))}
      />
      {amounts}
    </Group>
  );
}

interface AxisSelectProps {
  title: MessageKey;
  value: string | null;
  options: readonly string[];
  label: (column: string) => string;
  onChange: (column: string | null) => void;
}

function AxisSelect({ title, value, options, label, onChange }: AxisSelectProps) {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className={HEADING}>
        {t(title)}
      </label>
      <select id={id} value={value ?? ''} onChange={(event) => onChange(event.target.value === '' ? null : event.target.value)} className={`${SETTINGS_SELECT} font-mono text-figure`}>
        <option value="">–</option>
        {options.map((column) => (
          <option key={column} value={column}>
            {label(column)}
          </option>
        ))}
      </select>
    </>
  );
}

interface ColumnChecksProps {
  legend: MessageKey;
  /** A pie takes one value column, so its list is radios. */
  single?: boolean;
  options: readonly string[];
  picked: readonly string[];
  label: (column: string) => string;
  onToggle: (column: string, on: boolean) => void;
  /** Placed after the list. */
  children?: ReactNode;
}

function ColumnChecks({ legend, single = false, options, picked, label, onToggle, children }: ColumnChecksProps) {
  const name = useId();
  return (
    <fieldset className="mt-2 flex flex-col gap-0.5">
      <legend className={`${HEADING} mb-1.5`}>{t(legend)}</legend>
      {options.length === 0 && <p className={HINT}>{t('widgets.no_numeric_columns')}</p>}
      {options.map((column) => (
        <label key={column} className="flex min-h-7 cursor-pointer items-center gap-2.5 font-mono text-figure">
          <input
            type={single ? 'radio' : 'checkbox'}
            name={name}
            checked={picked.includes(column)}
            onChange={(event) => onToggle(column, event.target.checked)}
            className="size-4 accent-accent"
          />
          {label(column)}
        </label>
      ))}
      {children}
    </fieldset>
  );
}
