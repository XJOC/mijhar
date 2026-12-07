import type { CSSProperties } from 'react';

import { Amount } from '../../../components/Riyal';
import { t } from '../../../i18n';
import type { ChartData } from './chartData';
import type { Direction } from './chartConfig';
import { formatFixed } from './format';
import type { ChartTip } from './tooltip';

// Room between the crosshair and the tooltip, in pixels.
const GAP = 12;

interface ChartTooltipProps {
  tip: ChartTip;
  data: ChartData;
  /** One per series for axis charts, one per slice for a pie. */
  colors: readonly string[];
  pie: boolean;
  dir: Direction;
}

interface TipRow {
  name: string;
  color: string | undefined;
  value: number | null;
  money: boolean;
  decimals: number | null;
}

function tipRows({ tip, data, colors, pie }: ChartTooltipProps): TipRow[] {
  return tip.points.map((point) => {
    const series = data.series[pie ? 0 : point.series];
    return {
      name: series?.name ?? '',
      color: colors[pie ? point.index : point.series],
      value: point.value,
      money: series?.money === true,
      decimals: series?.decimals ?? null,
    };
  });
}

function TipValue({ row }: { row: TipRow }) {
  if (row.value === null) {
    return <>{t('value.null')}</>;
  }
  const text = formatFixed(row.value, row.decimals);
  return row.money ? <Amount>{text}</Amount> : <>{text}</>;
}

// The plot runs left to right whatever the page direction, so the side is physical.
function place(tip: ChartTip): CSSProperties {
  const side = tip.flip ? { right: `calc(100% - ${String(tip.x - GAP)}px)` } : { left: tip.x + GAP };
  return { ...side, top: tip.y, transform: tip.centred ? 'translateY(-50%)' : undefined };
}

/**
 * The raised panel beside the crosshair: the x label, then each series with
 * its swatch and value in mono. Its text runs in the page's direction.
 */
export function ChartTooltip(props: ChartTooltipProps) {
  const { tip, data, dir } = props;
  const first = tip.points[0];
  return (
    <div
      aria-hidden="true"
      dir={dir}
      style={place(tip)}
      className="pointer-events-none absolute z-10 flex flex-col gap-1 rounded-md border border-seam-strong bg-panel-2 px-2.75 py-2.25 whitespace-nowrap"
    >
      {first !== undefined && <p className="text-label-small text-muted">{data.labels[first.index]}</p>}
      {tipRows(props).map((row, index) => (
        <p key={index} className="flex items-center gap-1.5 text-label text-ink-2">
          <span aria-hidden="true" className="h-0.75 w-2.5 shrink-0 rounded-hair" style={{ backgroundColor: row.color }} />
          <span>{row.name}</span>
          <span dir="ltr" className="ms-auto ps-3 font-mono text-figure text-ink">
            <TipValue row={row} />
          </span>
        </p>
      ))}
    </div>
  );
}
