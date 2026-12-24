import { useId, type ReactNode } from 'react';

import type { QueryResult, VisualConfig, TableColumn } from '../../api/types';
import { t, type MessageKey } from '../../i18n';
import { toggleMoney, valueColumns } from './previewInput';

export const HEADING = 'text-label font-medium text-ink-2';
export const HINT = 'text-label-small text-muted';
/** A select inside the settings column, which stands on the ground (DESIGN.md, Card editor). */
export const SETTINGS_SELECT =
  'h-field w-full rounded-md border border-seam-strong bg-panel px-2.5 text-control text-ink transition-colors duration-150 ease-standard hover:border-muted';

/** The database's own names are code; one the admin wrote is words. */
export function nameFace(column: string, shown: string): string {
  return shown.startsWith(column) ? 'font-mono text-code' : '';
}

interface SettingsGroupProps {
  title: string;
  /** Its lists change after a run, and a screen reader hears that they did. */
  live?: boolean;
  children: ReactNode;
}

/** One group of the settings beside what is edited: its name, then its controls. Room alone parts it from the next. */
export function SettingsGroup({ title, live = false, children }: SettingsGroupProps) {
  return (
    <section aria-live={live ? 'polite' : undefined} className="flex min-w-0 flex-col gap-2 px-4 pt-2.5 pb-4 wrap-anywhere">
      <h4 className="text-control font-bold">{title}</h4>
      {children}
    </section>
  );
}

/** A column's name, with a note when the last preview's result no longer has it. */
export function columnLabeller(result: QueryResult, named: readonly TableColumn[] = []): (column: string) => string {
  return (column) => {
    const name = named.find((item) => item.name === column)?.label ?? column;
    return result.columns.includes(column) ? name : `${name} ${t('widgets.column_missing')}`;
  };
}

interface AxisSelectProps {
  title: MessageKey;
  value: string | null;
  options: readonly string[];
  label: (column: string) => string;
  onChange: (column: string | null) => void;
}

export function AxisSelect({ title, value, options, label, onChange }: AxisSelectProps) {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className={HEADING}>
        {t(title)}
      </label>
      <select id={id} value={value ?? ''} onChange={(event) => onChange(event.target.value === '' ? null : event.target.value)} className={`${SETTINGS_SELECT} ${value === null ? '' : nameFace(value, label(value))}`}>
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
  /** One value column only, so the list is radios. */
  single?: boolean;
  /** The most columns that may be picked; the others are disabled once it is reached. */
  max?: number;
  options: readonly string[];
  picked: readonly string[];
  label: (column: string) => string;
  onToggle: (column: string, on: boolean) => void;
  /** Placed after the list. */
  children?: ReactNode;
}

export function ColumnChecks({ legend, single = false, max, options, picked, label, onToggle, children }: ColumnChecksProps) {
  const name = useId();
  const full = max !== undefined && picked.length >= max;
  return (
    <fieldset className="mt-2 flex flex-col gap-0.5">
      <legend className={`${HEADING} mb-1.5`}>{t(legend)}</legend>
      {options.length === 0 && <p className={HINT}>{t('widgets.no_numeric_columns')}</p>}
      {options.map((column) => (
        <label key={column} className={`flex min-h-option cursor-pointer items-center gap-2.5 text-control ${nameFace(column, label(column))}`}>
          <input
            type={single ? 'radio' : 'checkbox'}
            name={name}
            checked={picked.includes(column)}
            disabled={full && !picked.includes(column)}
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

interface AmountsProps {
  result: QueryResult;
  visual: VisualConfig;
  label: (column: string) => string;
  onVisual: (visual: VisualConfig) => void;
}

/** The amount checklist: the numeric columns shown with the riyal symbol. */
export function Amounts({ result, visual, label, onVisual }: AmountsProps) {
  const options = valueColumns(result, visual.money);
  return (
    <ColumnChecks legend="widgets.money" options={options} picked={visual.money} label={label} onToggle={(column, on) => onVisual(toggleMoney(options, visual, column, on))}>
      <p className={HINT}>{t('widgets.money_hint')}</p>
    </ColumnChecks>
  );
}
