import { useContext, useMemo } from 'react';

import type { QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { CardContext } from '../drillContext';
import { ChartProblemView } from './ChartProblemView';
import { MobileRegionList, RegionList } from './RegionList';
import { RegionTiles } from './RegionTiles';
import { computeRegions, excludedRegions, regionText, type RegionMap } from './regions';
import { useSize } from './useSize';

interface RegionChartProps {
  result: QueryResult;
  visual: VisualConfig;
  title: string;
  rows: number;
}

function Body({ map, column, title, rows, total }: Pick<RegionChartProps, 'title' | 'rows'> & { map: RegionMap; column: string; total: number }) {
  const { ref, size } = useSize<HTMLDivElement>();
  const preview = useContext(CardContext).id === null;
  const withList = size !== null && size.width >= 460 && rows >= 2;
  // Reset the roving tab stop if the focused region disappears after a filter change.
  const positions = map.tiles.map((tile) => tile.value ? '1' : '0').join('');
  return (
    <div role="group" aria-label={regionText(title, map)} className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto">
      <div ref={ref} className="flex min-h-68 flex-1 gap-3">
        <RegionTiles key={positions} column={column} map={map} showValue={!withList && (size === null || size.width >= 250)} />
        {withList && <RegionList map={map} width={size.width} height={size.height} />}
      </div>
      {(preview || rows > 1) && map.excluded > 0 && (
        <p className="text-label-small text-muted wrap-anywhere">{excludedRegions(map, total)}</p>
      )}
      {map.duplicate && <p className="text-label-small text-muted">{t('regions.duplicate')}</p>}
      <MobileRegionList map={map} />
    </div>
  );
}

/** A fixed west-to-east grid; the dashboard already handles loading and request errors. */
export function RegionChart({ result, visual, title, rows }: RegionChartProps) {
  const computed = useMemo(() => computeRegions(result, visual), [result, visual]);
  if (!computed.ok) {
    if (computed.problem === 'empty') return <ChartProblemView problem={{ kind: 'empty' }} />;
    return <p role="alert" className="py-4 text-control text-ink-2 text-pretty">{t(`regions.${computed.problem}`)}</p>;
  }
  return <Body map={computed.map} column={visual.x ?? ''} title={title} rows={rows} total={result.rows.length} />;
}
