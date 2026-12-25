import { useMemo } from 'react';

import type { BuilderDef } from '../../api/builder';
import type { ChartType, QueryResult, VisualConfig } from '../../api/types';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { readsAxes } from '../dashboards/charts/axes';
import { Amounts, AxisSelect, ColumnChecks, columnLabeller, HINT, SettingsGroup } from './columnControls';
import { ComboColumns } from './ComboColumns';
import { FunnelColumns } from './FunnelColumns';
import { GaugeColumns } from './GaugeColumns';
import { HBarColumns } from './HBarColumns';
import { KpiColumns } from './KpiColumns';
import type { PeriodSource } from './periodEditor';
import { clearAxes, keepSaved, needsAxes, shownAxes, toggleY, usesBuilderSummary, valueColumns, xColumns, type ShownAxes } from './previewInput';
import { PlotOptions } from './PlotOptions';
import { RareColumns } from './RareColumns';
import { ProgressColumns } from './ProgressColumns';
import type { TypeColumnsProps } from './typeColumns';

export { SETTINGS_SELECT } from './columnControls';

interface ColumnSources {
  builder?: BuilderDef | null;
  periodSource?: PeriodSource;
}

interface ColumnsGroupProps extends ColumnSources {
  type: ChartType;
  visual: VisualConfig;
  /** The last successful preview; null before one ran. */
  result: QueryResult | null;
  onVisual: (visual: VisualConfig) => void;
}

/** The types that existed before the new ones: axes for the plotted types, labels and one value for a pie, a one-line rule for the table. */
function PlainColumns({ type, visual, result, label, onVisual }: TypeColumnsProps & { type: ChartType }) {
  const amounts = <Amounts result={result} visual={visual} label={label} onVisual={onVisual} />;
  if (!needsAxes(type)) {
    return (
      <>
        <p className={HINT}>{t('editor.table_rule')}</p>
        {amounts}
      </>
    );
  }
  const pie = type === 'pie';
  const yOptions = valueColumns(result, visual.y);
  return (
    <>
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
      {!pie && <PlotOptions type={type} visual={visual} result={result} label={label} onVisual={onVisual} />}
      {amounts}
    </>
  );
}

type ColumnsOfProps = Omit<TypeColumnsProps, 'result'> & ColumnSources & { type: ChartType; result: QueryResult | null };

function NeedsRun() {
  return <p className={HINT}>{t('editor.columns_need_run')}</p>;
}

/**
 * The same component holds the settings with a result and without one: a setting that hides the preview must not
 * mount its own control again, which would drop the keyboard focus.
 */
function ColumnsOf({ type, builder, periodSource, result, ...props }: ColumnsOfProps) {
  if (type === 'kpi' && (result !== null || periodSource !== undefined || props.visual.period !== undefined)) {
    return <KpiColumns {...props} result={result} periodSource={periodSource} />;
  }
  if (type === 'pivot') {
    return <RareColumns {...props} result={result} type={type} builder={builder} pending={<NeedsRun />} />;
  }
  if (result === null) return <NeedsRun />;
  return <ResultColumns {...props} result={result} type={type} />;
}

function ResultColumns({ type, ...props }: TypeColumnsProps & { type: Exclude<ChartType, 'pivot'> }) {
  switch (type) {
    case 'sankey':
    case 'map':
    case 'waterfall':
      return <RareColumns {...props} type={type} />;
    case 'kpi':
      return <KpiColumns {...props} />;
    case 'progress':
      return <ProgressColumns {...props} />;
    case 'gauge':
      return <GaugeColumns {...props} />;
    case 'hbar':
      return <HBarColumns {...props} />;
    case 'combo':
      return <ComboColumns {...props} />;
    case 'funnel':
      return <FunnelColumns {...props} />;
    default:
      return <PlainColumns type={type} {...props} />;
  }
}

/** A column the pick filled is marked "تلقائي" in every picker, so the admin sees it is not saved. */
function withAutoMark(label: (column: string) => string, shown: ShownAxes): (column: string) => string {
  return (column) => {
    const automatic = (shown.autoX && column === shown.visual.x) || (shown.autoY && shown.visual.y.includes(column));
    return automatic ? `${label(column)} (${t('editor.auto_axis')})` : label(column);
  };
}

/**
 * The columns the card draws, by type (DESIGN.md, Card editor): each type
 * names the columns it reads and the settings that go with them. Before the
 * first run there are no columns to choose from, and the saved choices stay
 * as they are.
 */
export function ColumnsGroup({ type, visual, result, onVisual, builder, periodSource }: ColumnsGroupProps) {
  const shown = useMemo(() => shownAxes(result, type, visual), [result, type, visual]);
  const savedAxes =
    result !== null && !usesBuilderSummary(visual) && readsAxes(type, visual) && (visual.x !== null || visual.y.length > 0);
  return (
    <SettingsGroup title={t('editor.columns')} live>
      <ColumnsOf
        type={type}
        builder={builder}
        periodSource={periodSource}
        visual={result === null ? visual : shown.visual}
        result={result}
        label={result === null ? (name) => name : withAutoMark(columnLabeller(result, visual.table_columns), shown)}
        onVisual={result === null ? onVisual : (next) => onVisual(keepSaved(visual, shown.visual, next))}
      />
      {savedAxes && (
        <Button className="self-start" onClick={() => onVisual(clearAxes(visual))}>
          {t('editor.reset_axes')}
        </Button>
      )}
    </SettingsGroup>
  );
}
