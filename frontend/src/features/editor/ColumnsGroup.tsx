import type { ChartType, QueryResult, VisualConfig } from '../../api/types';
import { t } from '../../i18n';
import { Amounts, AxisSelect, ColumnChecks, columnLabeller, Group, HEADING, HINT } from './columnControls';
import { ComboColumns } from './ComboColumns';
import { FunnelColumns } from './FunnelColumns';
import { GaugeColumns } from './GaugeColumns';
import { HBarColumns } from './HBarColumns';
import { KpiColumns } from './KpiColumns';
import { needsAxes, toggleY, valueColumns, xColumns } from './previewInput';
import { ProgressColumns } from './ProgressColumns';
import type { TypeColumnsProps } from './typeColumns';

export { SETTINGS_SELECT } from './columnControls';

interface ColumnsGroupProps {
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
        <h2 className={HEADING}>{t('editor.columns')}</h2>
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
      {amounts}
    </>
  );
}

function ColumnsOf({ type, ...props }: TypeColumnsProps & { type: ChartType }) {
  switch (type) {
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

/**
 * The columns the card draws, by type (DESIGN.md, Card editor): each type
 * names the columns it reads and the settings that go with them. Before the
 * first run there are no columns to choose from, and the saved choices stay
 * as they are.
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
  return (
    <Group>
      <ColumnsOf type={type} visual={visual} result={result} label={columnLabeller(result)} onVisual={onVisual} />
    </Group>
  );
}
