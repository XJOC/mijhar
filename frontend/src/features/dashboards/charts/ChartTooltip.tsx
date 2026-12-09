import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

import { Amount } from '../../../components/Riyal';
import { t } from '../../../i18n';
import type { ChartData } from './chartData';
import type { Direction } from './chartConfig';
import { formatFixed } from './format';
import { tipLeft, type ChartTip } from './tooltip';

interface ChartTooltipProps {
  tip: ChartTip;
  data: ChartData;
  /** One per series for axis charts, one per slice for a pie. */
  colors: readonly string[];
  pie: boolean;
  dir: Direction;
  /** Per series: drawn as bars, so its swatch is a square instead of a short line. */
  squares?: readonly boolean[];
  /** The last line, after a seam: what a click on this mark does. Absent where the mark does nothing. */
  hint?: string | null;
}

interface TipRow {
  name: string;
  color: string | undefined;
  square: boolean;
  value: number | null;
  money: boolean;
  decimals: number | null;
}

function tipRows({ tip, data, colors, pie, squares = [] }: ChartTooltipProps): TipRow[] {
  return tip.points.map((point) => {
    const series = data.series[pie ? 0 : point.series];
    return {
      name: series?.name ?? '',
      color: colors[pie ? point.index : point.series],
      square: squares[point.series] === true,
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
// Until its width is measured the tooltip is laid out but not shown.
function place(tip: ChartTip, width: number | null): CSSProperties {
  return {
    left: width === null ? 0 : tipLeft(tip, width),
    top: tip.y,
    transform: tip.centred ? 'translateY(-50%)' : undefined,
    visibility: width === null ? 'hidden' : undefined,
  };
}

/** The tooltip's own width, read after each layout and before the browser paints. */
function useWidth(tip: ChartTip) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element !== null) {
      setWidth(element.offsetWidth);
    }
  }, [tip]);
  return { ref, width };
}

/**
 * The raised panel beside the crosshair: the x label, then each series with
 * its swatch and value in mono. Its text runs in the page's direction.
 */
export function ChartTooltip(props: ChartTooltipProps) {
  const { tip, data, dir } = props;
  const first = tip.points[0];
  const { ref, width } = useWidth(tip);
  return (
    <div
      ref={ref}
      aria-hidden="true"
      dir={dir}
      style={place(tip, width)}
      className="pointer-events-none absolute z-10 flex flex-col gap-1 rounded-md border border-seam-strong bg-panel-2 px-2.75 py-2.25 whitespace-nowrap"
    >
      {first !== undefined && <p className="text-label-small text-muted">{data.shown[first.index]}</p>}
      {tipRows(props).map((row, index) => (
        <p key={index} className="flex items-center gap-1.5 text-label text-ink-2">
          <span aria-hidden="true" className={`shrink-0 rounded-hair ${row.square ? 'size-2' : 'h-0.75 w-2.5'}`} style={{ backgroundColor: row.color }} />
          <span>{row.name}</span>
          <span dir="ltr" className="ms-auto ps-3 font-mono text-figure text-ink">
            <TipValue row={row} />
          </span>
        </p>
      ))}
      {props.hint !== undefined && props.hint !== null && <p className="border-t border-seam pt-1.5 text-label-small text-muted">{props.hint}</p>}
    </div>
  );
}
