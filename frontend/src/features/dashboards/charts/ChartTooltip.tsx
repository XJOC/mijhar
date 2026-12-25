import { useContext, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

import { FLOATING } from '../../../components/menu';
import { Amount } from '../../../components/Amount';
import { t } from '../../../i18n';
import { MenuOpenContext } from '../drillContext';
import { seriesLabel, type ChartData, type Series } from './chartData';
import type { Direction } from './chartConfig';
import { formatFixed } from './format';
import { namesSeries } from './splitData';
import { pileShare, pileTotal, shareText } from './stack';
import { tipLeft, type ChartTip } from './tooltip';

interface ChartTooltipProps {
  tip: ChartTip;
  data: ChartData;
  /** One per series for axis charts, one per slice for a pie. */
  colors: readonly string[];
  pie: boolean;
  shares?: readonly string[];
  dir: Direction;
  /** Per series: drawn as bars, so its swatch is a square instead of a short line. */
  squares?: readonly boolean[];
  /** The series the keyboard is on, in a split chart. */
  current?: number | null;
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
  /** Its part of the pile, where the plot draws shares. */
  share: string | null;
  current: boolean;
}

/** The series that make the pile: a combo's lines measure something else, and count in no total. */
function pileParts({ data, squares }: ChartTooltipProps): Series[] {
  return squares === undefined ? data.series : data.series.filter((_, index) => squares[index] === true);
}

function tipRows(props: ChartTooltipProps): TipRow[] {
  const { tip, data, colors, pie, squares = [], current = null } = props;
  const parts = pileParts(props);
  const rows = tip.points.map((point) => {
    const series = data.series[pie ? 0 : point.series];
    const share = data.stack === 'percent' && series !== undefined ? pileShare(parts, parts.indexOf(series), point.index) : null;
    return {
      name: series === undefined ? '' : seriesLabel(series),
      color: colors[pie ? point.index : point.series],
      square: squares[point.series] === true,
      value: series?.values[point.index] ?? null,
      money: series?.money === true,
      decimals: series?.decimals ?? null,
      share: share === null ? null : shareText(share),
      current: point.series === current,
    };
  });
  // A value with no row here is not one that is empty.
  return data.split === undefined ? rows : rows.filter(({ value }) => value !== null);
}

/** The whole of a pile, which its height shows and no part says. */
function totalRow(props: ChartTooltipProps): TipRow | null {
  const index = props.tip.points[0]?.index;
  const parts = pileParts(props);
  const [first] = parts;
  const total = props.data.stack === undefined || index === undefined ? null : pileTotal(parts, index);
  return total === null || first === undefined ? null : { name: t('chart.total'), color: undefined, square: false, value: total, money: first.money, decimals: first.decimals, share: null, current: false };
}

function TipValue({ row }: { row: TipRow }) {
  if (row.value === null) {
    return <>{t('value.null')}</>;
  }
  const text = formatFixed(row.value, row.decimals);
  return row.money ? <Amount>{text}</Amount> : <>{text}</>;
}

function Swatch({ row }: { row: TipRow }) {
  return <span aria-hidden="true" className={`shrink-0 rounded-hair ${row.square ? 'size-2' : 'h-0.75 w-2.5'}`} style={{ backgroundColor: row.color }} />;
}

const FIGURE = 'ms-auto ps-3 font-figure text-figure text-ink';

/** One series' point on one line: the card's title has already said what is measured. A slice keeps its colour beside its name. */
function Reading({ label, row, share, pie }: { label: string; row: TipRow; share: string | undefined; pie: boolean }) {
  return (
    <p className="flex items-center gap-1.5 text-label text-ink-2">
      {pie && <Swatch row={{ ...row, square: true }} />}
      <span className="min-w-0 whitespace-normal wrap-anywhere">{label}</span>
      <span dir="ltr" className={`${FIGURE} font-semibold`}>
        <TipValue row={row} />
      </span>
      {share && <span dir="ltr" className="font-figure text-muted">{share}</span>}
    </p>
  );
}

/** Keep the full tooltip inside the canvas, including slices at twelve and six o'clock. One taller than its plot rises over the legend: under the plot the next card would cover its last lines. */
function useTipPosition(tip: ChartTip) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element !== null) {
      const { offsetWidth: width, offsetHeight: height } = element;
      setBox((prev) => prev?.width === width && prev.height === height ? prev : { width, height });
    }
  }, [tip]);
  const height = box?.height ?? 0;
  const position: CSSProperties = {
    left: box === null ? 0 : tipLeft(tip, box.width),
    top: tip.centred ? `clamp(0px, ${String(tip.y - height / 2)}px, 100% - ${String(height)}px)` : `min(${String(tip.y)}px, 100% - ${String(height)}px)`,
    visibility: box === null ? 'hidden' : undefined,
  };
  return { ref, position };
}

/**
 * The raised panel beside the crosshair: the x label with its value, or under
 * it each of several series with its swatch and value. Its text runs in the
 * page's direction. A click's menu repeats its figures, so it gives way to one.
 */
export function ChartTooltip(props: ChartTooltipProps) {
  return useContext(MenuOpenContext) ? null : <TipPanel {...props} />;
}

function TipPanel(props: ChartTooltipProps) {
  const { tip, data, dir, pie } = props;
  const first = tip.points[0];
  const label = first === undefined ? '' : (data.shown[first.index] ?? '');
  const share = first && props.shares?.[first.index];
  const rows = tipRows(props);
  const [only] = rows;
  const total = totalRow(props);
  const { ref, position } = useTipPosition(tip);
  return (
    <div
      ref={ref}
      aria-hidden="true"
      dir={dir}
      style={position}
      className={`pointer-events-none absolute z-10 flex max-w-full flex-col gap-1 ${FLOATING} px-2.75 py-2.25 whitespace-nowrap`}
    >
      {!namesSeries(data) && only !== undefined ? (
        <Reading label={label} row={only} share={share} pie={pie} />
      ) : (
        <>
          {first !== undefined && <p className="text-label-small whitespace-normal text-muted wrap-anywhere">{label}</p>}
          {rows.map((row, index) => (
            <p key={index} className={`flex items-center gap-1.5 text-label ${row.current ? 'font-semibold text-ink' : 'text-ink-2'}`}>
              <Swatch row={row} />
              <span className="min-w-0 truncate">{row.name}</span>
              <span dir="ltr" className={FIGURE}>
                <TipValue row={row} />
              </span>
              {row.share !== null && <span dir="ltr" className="font-figure text-muted">{row.share}</span>}
            </p>
          ))}
          {total !== null && (
            <p className="flex items-center gap-1.5 border-t border-seam pt-1.5 text-label text-ink-2">
              {total.name}
              <span dir="ltr" className={`${FIGURE} font-semibold`}>
                <TipValue row={total} />
              </span>
            </p>
          )}
        </>
      )}
      {props.hint !== undefined && props.hint !== null && <p className="border-t border-seam pt-1.5 text-label-small whitespace-normal text-muted wrap-anywhere">{props.hint}</p>}
    </div>
  );
}
