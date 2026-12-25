import type { QueryResult, VisualConfig } from '../../../api/types';
import { writtenUnit } from '../../../components/currency';
import { t } from '../../../i18n';
import { seriesLabel, toChartData, type ChartData, type PlotType } from '../../dashboards/charts/chartData';
import { chartConfig, chartRoom, type ChartTheme, type PlotConfig } from '../../dashboards/charts/chartConfig';
import { computeCombo, type Combo } from '../../dashboards/charts/combo';
import { comboConfig } from '../../dashboards/charts/comboConfig';
import { plotColors } from '../../dashboards/charts/palette';
import { plotFace, wordWidth } from '../../dashboards/charts/plotFace';
import { Chart } from '../../dashboards/charts/register';
import { leftOut, namesSeries } from '../../dashboards/charts/splitData';
import { problemBody, type Box, type Paint } from './bodies';
import type { CardContext } from './cards';
import { div, img, smart, span, txt, type Html } from './html';
import { pieLayout, pieMarkup, printedPie } from './pie';
import { pieDetails } from './pieDetails';

/** Charts are drawn at twice their size, so lines stay sharp on paper. */
const SCALE = 2;
const LEGEND_HEIGHT = 20;

/**
 * One chart as a PNG data URL. The canvas is not in the page and is emptied at
 * once, so only one chart's pixels are held at any time.
 */
function drawChart(config: PlotConfig, box: Box): string {
  const canvas = document.createElement('canvas');
  canvas.width = box.width;
  canvas.height = box.height;
  const still = {
    ...config,
    options: { ...config.options, responsive: false, maintainAspectRatio: false, animation: false as const, devicePixelRatio: SCALE },
  } as PlotConfig;
  const chart = new Chart(canvas, still);
  try {
    return canvas.toDataURL('image/png');
  } finally {
    chart.destroy();
    canvas.width = 0;
    canvas.height = 0;
  }
}

function swatch(color: string, line: boolean): Html {
  return div(`display:flex;width:${line ? '10' : '8'}px;height:${line ? '3' : '8'}px;background:${color};border-radius:1px`);
}

interface LegendItem {
  name: string;
  color: string;
  line?: boolean;
  /** What a scale of its own needs said on paper: its side and its unit. */
  note?: string;
}

/** The series' names, and at the row's end what is said of all of them. */
function legendRow(items: readonly LegendItem[], end: string | null, paint: Paint): Html {
  return div(`display:flex;align-items:center;justify-content:space-between;height:${String(LEGEND_HEIGHT)}px;font-size:11px;color:${paint.colors.ink2}`, [
    div(
      'display:flex;gap:12px',
      items.map((item) => div('display:flex;align-items:center;gap:5px', [swatch(item.color, item.line === true), span('', smart(item.name)), item.note ? span(`color:${paint.colors.muted}`, txt(item.note)) : null])),
    ),
    end === null ? null : span(`color:${paint.colors.muted}`, txt(end)),
  ]);
}

/** The face the plot's pixels allow, as the screen asks it: the legend's row is taken off first. */
export function printedFace(data: ChartData, type: PlotType, box: Box, legendShown: boolean, theme: ChartTheme) {
  const named = legendShown && namesSeries(data);
  const size: Box = { width: box.width, height: Math.max(box.height - (named ? LEGEND_HEIGHT + 4 : 0), 60) };
  return { face: plotFace(data, type, size, wordWidth(theme)), size, named };
}

function axisPlot(data: ChartData, type: PlotType, box: Box, rows: number, paint: Paint, theme: ChartTheme): Html {
  const { face, size, named } = printedFace(data, type, box, chartRoom(rows).legend, theme);
  const config = chartConfig(data, type, theme, () => undefined, rows, undefined, face);
  const colors = plotColors(theme, data, type);
  const series = data.series.map((one, index) => ({ name: seriesLabel(one), color: colors[index] ?? theme.accent }));
  // The unit is in the card's header, as on screen.
  const legend = named ? legendRow(series, leftOut(data), paint) : null;
  return div('display:flex;flex-direction:column;gap:4px', [legend, img(drawChart(config, size), size.width, size.height)]);
}

/** Line, bar, area and pie cards: Chart.js draws the plot into an image, the legend is written beside it. */
export function plotBody(type: PlotType, result: QueryResult, visual: VisualConfig, box: Box, widget: { height: number; title: string }, ctx: CardContext): Html {
  const { paint, theme } = ctx;
  const checked = toChartData(result, visual, type);
  if (!checked.ok) {
    return problemBody(checked.problem, paint);
  }
  if (type !== 'pie') return axisPlot(checked.data, type, box, widget.height, paint, theme);
  const config = chartConfig(checked.data, type, theme, () => undefined, widget.height);
  const pie = printedPie(checked.data, plotColors(theme, checked.data, type));
  const layout = pieLayout(box, pie);
  if (layout.overflow) ctx.details?.push(...pieDetails(widget.title, pie, paint));
  const src = drawChart(config, { width: layout.side, height: layout.side });
  return pieMarkup(src, pie, layout, paint);
}

function comboLegend(combo: Combo, theme: ChartTheme, paint: Paint): Html {
  const colors = plotColors(theme, combo.data, 'bar');
  const money = !combo.secondAxis && combo.data.series.every((series) => series.money);
  const items = combo.data.series.map((series, index): LegendItem => {
    const line = combo.kinds[index] === 'line';
    const notes = [line ? t('combo.right_axis') : '', series.money ? writtenUnit() : ''].filter((note) => note !== '');
    return { name: seriesLabel(series), color: colors[index] ?? theme.accent, line, note: combo.secondAxis ? notes.join(' · ') : '' };
  });
  return legendRow(items, money ? writtenUnit() : null, paint);
}

export function comboBody(result: QueryResult, visual: VisualConfig, box: Box, rows: number, paint: Paint, theme: ChartTheme): Html {
  const computed = computeCombo(result, visual);
  if (!computed.ok) {
    return problemBody(computed.problem, paint);
  }
  const { combo } = computed;
  const showLegend = chartRoom(rows).legend;
  const size = { width: box.width, height: Math.max(box.height - (showLegend ? LEGEND_HEIGHT + 4 : 0), 60) };
  const config = comboConfig(combo, theme, () => undefined, rows);
  return div('display:flex;flex-direction:column;gap:4px', [showLegend ? comboLegend(combo, theme, paint) : null, img(drawChart(config, size), size.width, size.height)]);
}
