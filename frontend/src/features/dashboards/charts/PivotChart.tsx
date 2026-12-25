import { useMemo } from 'react';

import type { QueryResult, VisualConfig } from '../../../api/types';
import { displayedCell } from '../../../components/tableColumns';
import { t, type MessageKey } from '../../../i18n';
import { formatDateLabels } from './format';
import { computePivot } from './pivot';
import { PivotGrid, type PivotAxis } from './PivotGrid';
import { PivotSource } from './PivotSourceView';

interface Props {
  result: QueryResult;
  visual: VisualConfig;
  title: string;
  rows: number;
  /** The multi-level table's heading, where focus returns after a retry. */
  onReady?: ((element: HTMLElement | null) => void) | undefined;
}

function problem(reason: string): MessageKey {
  switch (reason) {
    case 'truncated':
      return 'pivot.cut';
    case 'rows':
    case 'cols':
      return 'pivot.limit';
    case 'empty':
      return 'result.empty';
    default:
      return 'pivot.shape';
  }
}

export function PivotChart(props: Props) {
  return props.visual.pivot_levels === undefined ? <FlatPivot {...props} /> : <PivotSource {...props} />;
}

function axisOf(visual: VisualConfig, column: string, raw: string[]): PivotAxis {
  const setting = visual.table_columns?.find((one) => one.name === column);
  const dates = formatDateLabels(raw);
  return { column, label: setting?.label || column, names: raw.map((name, i) => displayedCell(setting, name) ?? dates[i] ?? name) };
}

function FlatPivot({ result, visual, title }: Props) {
  const row = visual.x;
  const column = visual.col_col;
  const value = visual.y[0];
  const computed = useMemo(() => {
    if (!row || !column || !value) return null;
    return computePivot(result, { row, column, value });
  }, [result, row, column, value]);
  if (!row || !column || !value || !computed?.ok) {
    return <p role="alert" className="py-4 text-control text-ink-2">{t(problem(computed && !computed.ok ? computed.problem : 'columns'))}</p>;
  }
  return (
    <>
      {computed.pivot.duplicate && <p className="text-label text-ink-2">{t('pivot.duplicate')}</p>}
      <PivotGrid
        pivot={computed.pivot}
        title={title}
        row={axisOf(visual, row, computed.pivot.rows)}
        column={axisOf(visual, column, computed.pivot.cols)}
        totals={visual.totals ?? { rows: true, cols: true }}
        money={visual.money.includes(value)}
      />
    </>
  );
}
