import type { QueryResult, VisualConfig } from '../../../api/types';
import { plural, t } from '../../../i18n';
import { seriesLabel } from '../../dashboards/charts/chartData';
import { formatFigure } from '../../dashboards/charts/figure';
import { figureEm } from '../../dashboards/charts/figureWidth';
import { formatCell, formatNumber, formatShare } from '../../dashboards/charts/format';
import { computeFunnel } from '../../dashboards/charts/funnel';
import { barFigure, computeHBar, leadingRow, shortFigure, type HBar } from '../../dashboards/charts/hbar';
import { plotColors } from '../../dashboards/charts/palette';
import { problemBody, type Box, type Paint } from './bodies';
import { FIGURE, figure } from './figures';
import { div, isolate, smart, span, txt, type Html } from './html';
import type { PdfColors } from './palette';

const VALUE = 12.5;
const FOOT = 24;
const LEGEND = 20;
const MIN_PITCH = 22;
const MAX_PITCH = 40;
const GAP = 10;
// As on screen: the longest bar leaves room at its end for its figure, and a narrow cell stacks each row.
const LONGEST = 0.76;
const STACKS_AT = 292;
const STACKED_PITCH = 32;

/** A series' figure as the screen's list writes it: whole where the list is in the thousands. */
function written({ result, data, largest }: HBar, row: number, at: number): string {
  const exact = barFigure(result, data, row, at);
  const value = data.series[at]?.values[row] ?? null;
  // Past double precision a rounded figure would print wrong digits, and paper has no tooltip to correct them.
  const rounded = value !== null && Math.abs(value) > Number.MAX_SAFE_INTEGER ? exact : shortFigure(exact, value, largest);
  return rounded ?? formatCell(null);
}

interface Layout {
  stacked: boolean;
  multi: boolean;
  nameWidth: number;
  track: number;
  figureWidth: number;
  colors: readonly string[];
  leading: number;
}

function barLength(value: number | null, hbar: HBar, layout: Layout): number {
  if (value === null || hbar.largest <= 0) return 0;
  const room = layout.stacked ? layout.track : Math.max(0, Math.min(layout.track * LONGEST, layout.track - layout.figureWidth - GAP));
  return Math.max(1, (Math.max(value, 0) / hbar.largest) * room);
}

function bar(width: number, height: number, color: string): Html {
  return div(`width:${width.toFixed(1)}px;height:${String(height)}px;background:${color};border-radius:3px;flex-shrink:0`);
}

/** One row: the name, then each series' bar with its value at its end. One series leads with the brand's colour and the rest are pale. */
function barRow(hbar: HBar, row: number, pitch: number, layout: Layout, colors: PdfColors): Html {
  const { data, comparison } = hbar;
  const name = div(`display:flex;width:${String(layout.stacked ? layout.track : layout.nameWidth)}px;flex-shrink:0;overflow:hidden;white-space:nowrap;font-size:12px;font-weight:500;color:${colors.ink}`, smart(data.shown[row] ?? ''));
  const height = layout.stacked ? 6 : layout.multi ? 8 : Math.min(Math.max(pitch - 10, 14), 24);
  const value = (at: number) => figure(written(hbar, row, at), data.series[at]?.money === true && data.series[at]?.values[row] !== null, comparison[at] === true ? colors.muted : colors.ink, VALUE);
  const mark = (at: number) => bar(barLength(data.series[at]?.values[row] ?? null, hbar, layout), height, layout.multi || row === layout.leading ? (layout.colors[at] ?? colors.accent) : colors.pale);
  if (layout.stacked) {
    return div(`display:flex;flex-direction:column;justify-content:center;gap:3px;height:${String(pitch)}px`, data.series.flatMap((_, at) => [
      div('display:flex;justify-content:space-between;align-items:center;gap:8px', [at === 0 ? name : span('', txt('')), value(at)]),
      mark(at),
    ]));
  }
  const bars = data.series.map((_, at) => div(`display:flex;align-items:center;gap:${String(GAP)}px`, [mark(at), value(at)]));
  return div(`display:flex;align-items:center;gap:${String(GAP)}px;height:${String(pitch)}px`, [name, div('display:flex;flex-direction:column;justify-content:center;gap:2px', bars)]);
}

/** As on screen: the total where the values make one, and how many rows had no room. */
function barFoot(total: number | string | null, money: boolean, hidden: number, colors: PdfColors): Html | null {
  if (total === null && hidden === 0) return null;
  const more = hidden > 0 ? plural('hbar.more', hidden, formatNumber(hidden)) : '';
  return div(`display:flex;justify-content:space-between;align-items:center;height:${String(FOOT)}px;font-size:12px;color:${colors.muted}`, [
    total === null ? null : div('display:flex;align-items:center;gap:5px', [span('', txt(t('chart.total'))), figure(formatFigure(total), money, colors.ink2, 12)]),
    span('', txt(more)),
  ]);
}

function barLegend(names: readonly string[], colors: readonly string[], ink: string): Html {
  return div(`display:flex;gap:12px;align-items:center;height:${String(LEGEND)}px;font-size:11px;color:${ink}`, names.map((name, at) =>
    div('display:flex;align-items:center;gap:5px', [div(`width:8px;height:8px;border-radius:2px;background:${colors[at] ?? ''}`), span('', smart(name))]),
  ));
}

function layoutOf(hbar: HBar, box: Box, colors: PdfColors): Layout {
  const { data } = hbar;
  const stacked = box.width <= STACKS_AT;
  const longestName = Math.max(...data.shown.map((label) => label.length));
  const nameWidth = Math.round(Math.min(Math.max(longestName * 6.4 + 4, 56), Math.min(box.width * 0.34, 180)));
  const figureWidth = Math.max(...data.series.flatMap((series, at) => data.labels.map((_, row) => figureEm(written(hbar, row, at), '', series.money) * VALUE)));
  const palette = { accent: colors.accent, prev: colors.prev, slots: colors.chart, rest: [] };
  return {
    stacked,
    multi: data.series.length > 1,
    nameWidth,
    track: stacked ? box.width : box.width - nameWidth - GAP,
    figureWidth,
    colors: plotColors(palette, data, 'bar'),
    leading: leadingRow(data.series[0]?.values ?? [], null),
  };
}

/** Bars with a name and a value per row and the total under them: a bar list, a horizontal bar chart, or a short bar chart. */
export function barsBody(result: QueryResult, visual: VisualConfig, box: Box, paint: Paint, rows = 2): Html {
  const computed = computeHBar(result, visual);
  if (!computed.ok) {
    return problemBody(computed.problem, paint);
  }
  const { hbar } = computed;
  const { data } = hbar;
  const { colors } = paint;
  const layout = layoutOf(hbar, box, colors);
  const legend = layout.multi && rows >= 2 ? barLegend(data.series.map(seriesLabel), layout.colors, colors.ink2) : null;
  const room = box.height - FOOT - (legend === null ? 0 : LEGEND);
  const least = (layout.stacked ? STACKED_PITCH : MIN_PITCH) * (layout.multi ? data.series.length : 1);
  const shown = Math.min(data.labels.length, Math.max(Math.floor(room / least), 1));
  const pitch = Math.max(least, Math.min(MAX_PITCH * data.series.length, Math.floor(room / shown)));
  return div(`display:flex;flex-direction:column;height:${String(box.height)}px`, [
    legend,
    // As on screen: the rows stand together at the top and what is left stays under them.
    div('display:flex;flex-direction:column;flex:1', Array.from({ length: shown }, (_, row) => barRow(hbar, row, pitch, layout, colors))),
    barFoot(hbar.total, data.series[0]?.money === true, data.labels.length - shown, colors),
  ]);
}

/** One bar on a track: `share` is 0 to 1 of the track's width. */
export function trackBar(share: number, color: string, track: string, height: number): Html {
  const width = `${(Math.min(Math.max(share, 0), 1) * 100).toFixed(2)}%`;
  return div(`display:flex;width:100%;height:${String(height)}px;background:${track};border-radius:3px`, div(`width:${width};height:${String(height)}px;background:${color};border-radius:3px`));
}

export function funnelBody(result: QueryResult, visual: VisualConfig, box: Box, paint: Paint): Html {
  const computed = computeFunnel(result, visual);
  if (!computed.ok) {
    return problemBody(computed.problem, paint);
  }
  const { colors } = paint;
  const fit = Math.max(Math.floor((box.height - 14) / 24), 1);
  const steps = computed.funnel.steps.slice(0, fit);
  const rows = steps.map((step) => {
    const text = formatFigure(step.cell);
    const rate = step.conversion === null ? '' : ` · ${formatShare(step.conversion)}`;
    return div('display:flex;align-items:center;gap:10px;height:24px', [
      div(`display:flex;width:110px;font-size:12px;color:${colors.ink2};overflow:hidden;white-space:nowrap`, smart(step.name)),
      div('display:flex;flex:1', trackBar(step.share, colors.accent, colors.grid, 10)),
      div(`display:flex;${FIGURE};font-size:${String(VALUE)}px;font-weight:600;color:${colors.ink}`, isolate(txt(`${text}${rate}`))),
    ]);
  });
  const left = computed.funnel.steps.length - steps.length;
  const more = left > 0 ? div(`font-size:11px;color:${colors.muted}`, txt(t('pdf.and_more').replace('{count}', String(left)))) : null;
  return div('display:flex;flex-direction:column', [...rows, more]);
}
