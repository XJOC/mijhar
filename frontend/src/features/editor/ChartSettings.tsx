import type { ChartType, QueryResult, VisualConfig } from '../../api/types';
import { Checkbox, Field, inputClass } from '../../components/form';
import { t, type MessageKey } from '../../i18n';
import { CHART_TYPE_LABEL, CHART_TYPES } from './chartTypes';
import { needsAxes, toggleMoney, toggleY, valueColumns, xColumns } from './previewInput';

interface ChartSettingsProps {
  type: ChartType;
  visual: VisualConfig;
  /** The last successful preview; null before one ran. */
  result: QueryResult | null;
  onType: (type: ChartType) => void;
  onVisual: (visual: VisualConfig) => void;
}

export function ChartSettings({ type, visual, result, onType, onVisual }: ChartSettingsProps) {
  return (
    <div className="flex flex-col gap-3">
      <Field label={t('widgets.chart_type')}>
        {(props) => (
          <select
            {...props}
            value={type}
            onChange={(event) => {
              const picked = CHART_TYPES.find((item) => item === event.target.value);
              if (picked !== undefined) {
                onType(picked);
              }
            }}
            className={inputClass}
          >
            {CHART_TYPES.map((item) => (
              <option key={item} value={item}>
                {t(CHART_TYPE_LABEL[item])}
              </option>
            ))}
          </select>
        )}
      </Field>
      {type === 'kpi' && <p className="text-label-small text-muted">{t('kpi.columns')}</p>}
      {result === null ? (
        <SavedColumns axes={needsAxes(type)} visual={visual} />
      ) : (
        <ColumnPickers axes={needsAxes(type)} visual={visual} result={result} onVisual={onVisual} />
      )}
    </div>
  );
}

function SavedLine({ label, columns }: { label: MessageKey; columns: readonly string[] }) {
  return (
    <p>
      {t(label)}:{' '}
      <span dir="ltr" className="font-mono">
        {columns.length === 0 ? '–' : columns.join(', ')}
      </span>
    </p>
  );
}

/** Without a preview there are no columns to choose from, so the saved choices stay as they are. */
function SavedColumns({ axes, visual }: { axes: boolean; visual: VisualConfig }) {
  return (
    <div className="flex flex-col gap-1 text-control">
      {axes && <SavedLine label="widgets.axis_x" columns={visual.x === null ? [] : [visual.x]} />}
      {axes && <SavedLine label="widgets.axis_y" columns={visual.y} />}
      <SavedLine label="widgets.money" columns={visual.money} />
      {axes && <p className="text-label-small text-muted">{t('widgets.axes_need_preview')}</p>}
    </div>
  );
}

interface ColumnPickersProps {
  axes: boolean;
  visual: VisualConfig;
  result: QueryResult;
  onVisual: (visual: VisualConfig) => void;
}

/**
 * The x axis spans the row like the chart type above it; the value and
 * amount lists sit side by side below it, so no row is left half empty.
 * Every chart type can show amounts; KPI and table have no axes.
 */
function ColumnPickers({ axes, visual, result, onVisual }: ColumnPickersProps) {
  const xOptions = xColumns(result.columns, visual);
  const yOptions = valueColumns(result, visual.y);
  const moneyOptions = valueColumns(result, visual.money);
  const label = (column: string) => (result.columns.includes(column) ? column : `${column} ${t('widgets.column_missing')}`);
  return (
    <>
      {axes && (
        <Field label={t('widgets.axis_x')}>
          {(props) => (
            <select
              {...props}
              dir="ltr"
              value={visual.x ?? ''}
              onChange={(event) => onVisual({ ...visual, x: event.target.value === '' ? null : event.target.value })}
              className={`${inputClass} font-mono`}
            >
              <option value="">–</option>
              {xOptions.map((column) => (
                <option key={column} value={column}>
                  {label(column)}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      <div className={axes ? 'grid gap-3 sm:grid-cols-2' : 'flex flex-col'}>
        {axes && (
          <ColumnChecks
            legend="widgets.axis_y"
            options={yOptions}
            picked={visual.y}
            label={label}
            onToggle={(column, on) => onVisual(toggleY(yOptions, visual, column, on))}
          />
        )}
        <ColumnChecks
          legend="widgets.money"
          hint="widgets.money_hint"
          options={moneyOptions}
          picked={visual.money}
          label={label}
          onToggle={(column, on) => onVisual(toggleMoney(moneyOptions, visual, column, on))}
        />
      </div>
    </>
  );
}

interface ColumnChecksProps {
  legend: MessageKey;
  /** Placed after the list, so the rows of side-by-side lists line up. */
  hint?: MessageKey;
  options: readonly string[];
  picked: readonly string[];
  label: (column: string) => string;
  onToggle: (column: string, on: boolean) => void;
}

function ColumnChecks({ legend, hint, options, picked, label, onToggle }: ColumnChecksProps) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="text-control font-medium">{t(legend)}</legend>
      {options.length === 0 && <p className="text-label-small text-muted">{t('widgets.no_numeric_columns')}</p>}
      {options.map((column) => (
        <Checkbox key={column} label={label(column)} checked={picked.includes(column)} onChange={(on) => onToggle(column, on)} />
      ))}
      {hint !== undefined && <p className="text-label-small text-muted">{t(hint)}</p>}
    </fieldset>
  );
}
