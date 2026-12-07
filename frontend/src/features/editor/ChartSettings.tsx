import type { ChartType, VisualConfig } from '../../api/types';
import { Checkbox, Field, inputClass } from '../../components/form';
import { t } from '../../i18n';
import { CHART_TYPE_LABEL, CHART_TYPES } from './chartTypes';
import { axisColumns, moneyColumns, needsAxes, toggleMoney, toggleY } from './previewInput';

interface ChartSettingsProps {
  type: ChartType;
  visual: VisualConfig;
  /** The columns of the last successful preview; null before one ran. */
  columns: readonly string[] | null;
  onType: (type: ChartType) => void;
  onVisual: (visual: VisualConfig) => void;
}

export function ChartSettings({ type, visual, columns, onType, onVisual }: ChartSettingsProps) {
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
      {needsAxes(type) &&
        (columns === null ? <SavedAxes visual={visual} /> : <AxisPicker visual={visual} columns={columns} onVisual={onVisual} />)}
      <MoneyPicker visual={visual} columns={columns} onVisual={onVisual} />
    </div>
  );
}

/** Without a preview there are no columns to choose from, so the saved axes stay as they are. */
function SavedAxes({ visual }: { visual: VisualConfig }) {
  return (
    <div className="flex flex-col gap-1 text-control">
      <p>
        {t('widgets.axis_x')}:{' '}
        <span dir="ltr" className="font-mono">
          {visual.x ?? '–'}
        </span>
      </p>
      <p>
        {t('widgets.axis_y')}:{' '}
        <span dir="ltr" className="font-mono">
          {visual.y.length === 0 ? '–' : visual.y.join(', ')}
        </span>
      </p>
      <p className="text-label-small text-muted">{t('widgets.axes_need_preview')}</p>
    </div>
  );
}

interface AxisPickerProps {
  visual: VisualConfig;
  columns: readonly string[];
  onVisual: (visual: VisualConfig) => void;
}

function AxisPicker({ visual, columns, onVisual }: AxisPickerProps) {
  const options = axisColumns(columns, visual);
  const label = (column: string) => (columns.includes(column) ? column : `${column} ${t('widgets.column_missing')}`);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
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
            {options.map((column) => (
              <option key={column} value={column}>
                {label(column)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <fieldset className="flex flex-col gap-1">
        <legend className="text-control font-medium">{t('widgets.axis_y')}</legend>
        {options.map((column) => (
          <Checkbox
            key={column}
            label={label(column)}
            checked={visual.y.includes(column)}
            onChange={(on) => onVisual(toggleY(options, visual, column, on))}
          />
        ))}
      </fieldset>
    </div>
  );
}

interface MoneyPickerProps {
  visual: VisualConfig;
  columns: readonly string[] | null;
  onVisual: (visual: VisualConfig) => void;
}

/** Every chart type can show amounts, and none are picked until the admin picks them. */
function MoneyPicker({ visual, columns, onVisual }: MoneyPickerProps) {
  if (columns === null) {
    return (
      <p className="text-control">
        {t('widgets.money')}:{' '}
        <span dir="ltr" className="font-mono">
          {visual.money.length === 0 ? '–' : visual.money.join(', ')}
        </span>
      </p>
    );
  }
  const options = moneyColumns(columns, visual);
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="text-control font-medium">{t('widgets.money')}</legend>
      <p className="text-label-small text-muted">{t('widgets.money_hint')}</p>
      {options.map((column) => (
        <Checkbox
          key={column}
          label={columns.includes(column) ? column : `${column} ${t('widgets.column_missing')}`}
          checked={visual.money.includes(column)}
          onChange={(on) => onVisual(toggleMoney(options, visual, column, on))}
        />
      ))}
    </fieldset>
  );
}
