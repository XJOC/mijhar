import { useCallback, useMemo, useState } from 'react';

import type { QueryResult, VisualConfig } from '../../../api/types';
import { useMarks } from '../drillContext';
import { CurrencySign } from '../../../components/Amount';
import { t } from '../../../i18n';
import { resolveAxes } from './axes';
import { CanvasMarks } from './CanvasMarks';
import { ChartCanvas } from './ChartCanvas';
import { seriesLabel } from './chartData';
import { figureText } from './figure';
import { chartRoom } from './chartConfig';
import { ChartProblemView } from './ChartProblemView';
import { ChartTooltip } from './ChartTooltip';
import { computeCombo, type Combo, type SeriesKind } from './combo';
import { comboConfig } from './comboConfig';
import { plotColors } from './palette';
import { comboText } from './readerText';
import { useChartLook } from './theme';
import { sameTip, type ChartTip } from './tooltip';

interface ComboChartProps {
  result: QueryResult;
  visual: VisualConfig;
  /** The card's title: the name of its keyboard group. */
  title: string;
  /** The card's height in board rows: one row has no legend and fewer axis labels. */
  rows: number;
}

function Swatch({ kind, color }: { kind: SeriesKind; color: string | undefined }) {
  return <span aria-hidden="true" className={`rounded-hair ${kind === 'bar' ? 'size-2' : 'h-0.75 w-2.5'}`} style={{ backgroundColor: color }} />;
}

/** Above the plot at inline-start. A line on the second axis says which side its scale is on; a narrow card leaves that to the marks above the axes. */
function Legend({ combo, colors }: { combo: Combo; colors: readonly string[] }) {
  return (
    <ul className="flex flex-wrap gap-x-3.5 gap-y-1 text-label text-ink-2">
      {combo.data.series.map((series, index) => {
        const kind = combo.kinds[index] ?? 'bar';
        return (
          <li key={series.name} className="flex items-center gap-1.5">
            <Swatch kind={kind} color={colors[index]} />
            {seriesLabel(series)}
            {combo.secondAxis && kind === 'line' && <span className="text-muted @max-[300px]:hidden">{t('combo.right_axis')}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** One axis's mark: the swatch of its series and the currency's sign when it counts money. */
function AxisMark({ combo, kind, colors }: { combo: Combo; kind: SeriesKind; colors: readonly string[] }) {
  const index = combo.kinds.indexOf(kind);
  const series = combo.data.series[index];
  return (
    <span className="flex items-center gap-1.5 text-label text-muted">
      <Swatch kind={kind} color={colors[index]} />
      {series?.money === true && !(kind === 'bar' && combo.data.stack === 'percent') && <CurrencySign />}
    </span>
  );
}

/**
 * Two scales are named above their axes, in a one-row card too where the
 * legend is hidden, so they are never confused. One shared scale of
 * amounts needs only the sign.
 */
function AxisMarks({ combo, colors }: { combo: Combo; colors: readonly string[] }) {
  if (combo.secondAxis) {
    return (
      <div dir="ltr" className="flex justify-between">
        <AxisMark combo={combo} kind="bar" colors={colors} />
        <AxisMark combo={combo} kind="line" colors={colors} />
      </div>
    );
  }
  return combo.data.series.every((series) => series.money) ? (
    <span className="ms-auto text-label text-muted">
      <CurrencySign />
    </span>
  ) : null;
}

function Body({ combo, rows, result, visual, title }: { combo: Combo; rows: number; result: QueryResult; visual: VisualConfig; title: string }) {
  const look = useChartLook();
  const [tip, setTip] = useState<ChartTip | null>(null);
  // Chart.js reports on every pointer move; an unchanged tooltip keeps its render.
  const onTip = useCallback((next: ChartTip | null) => setTip((shown) => (sameTip(shown, next) ? shown : next)), []);
  const [active, setActive] = useState<number | null>(null);
  const marks = useMarks(result, resolveAxes(result, 'combo', visual).x);
  const first = combo.data.series[0];
  const drill = useMemo(
    () =>
      marks.active
        ? {
            clickable: (index: number) => marks.target(index) !== null,
            pick: (index: number, native: Event | null, canvas: HTMLCanvasElement) => marks.pick(index, native, canvas, figureText(first, index)),
            lit: marks.litIndex,
          }
        : undefined,
    [marks, first],
  );
  const config = useMemo(() => comboConfig(combo, look.theme, onTip, rows, drill), [combo, look, onTip, rows, drill]);
  const colors = plotColors(look.theme, combo.data, 'bar');
  const { legend } = chartRoom(rows);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {legend && <Legend combo={combo} colors={colors} />}
      <AxisMarks combo={combo} colors={colors} />
      {/* Chart.js sizes the canvas to its parent, which needs its own height. Keyed by theme
          because its plugins keep the colors they were made with. */}
      <div dir="ltr" className={`relative w-full flex-1 ${legend ? 'min-h-30' : 'min-h-0'}`} onPointerLeave={() => setTip(null)}>
        <ChartCanvas key={look.key} config={config} label={comboText(combo)} activeIndex={marks.active ? active : undefined} />
        {marks.active && <CanvasMarks marks={marks} label={title} names={combo.data.shown} figure={(index) => figureText(first, index)} onActive={setActive} />}
        {tip !== null && <ChartTooltip tip={tip} data={combo.data} colors={colors} pie={false} dir={look.theme.dir} squares={combo.kinds.map((kind) => kind === 'bar')} hint={marks.hint(tip.points[0]?.index ?? -1)} />}
      </div>
    </div>
  );
}

/** Bars with a line over one shared x axis, in one Chart.js plot (charts.md, "Bars with a line"). */
export function ComboChart({ result, visual, title, rows }: ComboChartProps) {
  const computed = computeCombo(result, visual);
  if (!computed.ok) {
    return <ChartProblemView problem={computed.problem} />;
  }
  return <Body combo={computed.combo} rows={rows} result={result} visual={visual} title={title} />;
}
