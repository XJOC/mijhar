import { useMemo } from 'react';

import type { ChartType, QueryResult, VisualConfig } from '../../api/types';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { readsAxes } from '../dashboards/charts/axes';
import { Amounts, AxisSelect, ColumnChecks, columnLabeller, Group, HEADING, HINT } from './columnControls';
import { ComboColumns } from './ComboColumns';
import { FunnelColumns } from './FunnelColumns';
import { GaugeColumns } from './GaugeColumns';
import { HBarColumns } from './HBarColumns';
import { KpiColumns } from './KpiColumns';
import { clearAxes, keepSaved, needsAxes, shownAxes, toggleY, valueColumns, xColumns, type ShownAxes } from './previewInput';
import { RareColumns } from './RareColumns';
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
    case 'pivot':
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
export function ColumnsGroup({ type, visual, result, onVisual }: ColumnsGroupProps) {
  const shown = useMemo(() => shownAxes(result, type, visual), [result, type, visual]);
  if (result === null) {
    return (
      <Group>
        <h2 className={HEADING}>{t('editor.columns')}</h2>
        <p className={HINT}>{t('editor.columns_need_run')}</p>
      </Group>
    );
  }
  const savedAxes = readsAxes(type, visual) && (visual.x !== null || visual.y.length > 0);
  return (
    <Group>
      <ColumnsOf
        type={type}
        visual={shown.visual}
        result={result}
        label={withAutoMark(columnLabeller(result, visual.table_columns), shown)}
        onVisual={(next) => onVisual(keepSaved(visual, shown.visual, next))}
      />
      {savedAxes && (
        <Button className="self-start" onClick={() => onVisual(clearAxes(visual))}>
          {t('editor.reset_axes')}
        </Button>
      )}
    </Group>
  );
}
