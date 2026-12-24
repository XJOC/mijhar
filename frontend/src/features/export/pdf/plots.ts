import type { QueryResult, VisualConfig } from '../../../api/types';
import { t } from '../../../i18n';
import { toChartData, type ChartData, type PlotType } from '../../dashboards/charts/chartData';
import { chartConfig, chartRoom, type ChartTheme, type PlotConfig } from '../../dashboards/charts/chartConfig';
import { computeCombo, type Combo } from '../../dashboards/charts/combo';
import { comboConfig, NARROW_PLOT } from '../../dashboards/charts/comboConfig';
import { plotColors } from '../../dashboards/charts/palette';
import { needsUnit, plotFace, wordWidth } from '../../dashboards/charts/plotFace';
import { Chart } from '../../dashboards/charts/register';
import { problemBody, type Box, type Paint } from './bodies';
import type { CardContext } from './cards';
import { div, img, smart, span, txt, type Html } from './html';
import { pieLayout, pieMarkup, printedPie } from './pie';
import { pieDetails } from './pieDetails';

/** Charts are drawn at twice their size, so lines stay sharp on paper. */
const SCALE = 2;
const LEGEND_HEIGHT = 20;
// The axes' labels take this much of a combo plot's width.
const AXES_WIDTH = 92;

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

/** The series' names, and the unit when no value on the plot carries it. */
function legendRow(items: readonly { name: string; color: string; line?: boolean }[], unit: boolean, paint: Paint): Html {
  return div(`display:flex;align-items:center;justify-content:space-between;height:${String(LEGEND_HEIGHT)}px;font-size:11px;color:${paint.colors.ink2}`, [
    div(
      'display:flex;gap:12px',
      items.map((item) => div('display:flex;align-items:center;gap:5px', [swatch(item.color, item.line === true), span('', smart(item.name))])),
    ),
    unit ? span(`color:${paint.colors.muted}`, txt(t('chart.in_riyals'))) : null,
  ]);
}

/** The face the plot's pixels allow, as the screen asks it: the legend's row is taken off first, then the unit's when one is needed. */
export function printedFace(data: ChartData, type: PlotType, box: Box, legendShown: boolean, theme: ChartTheme) {
  const measure = wordWidth(theme);
  const sized = (taken: boolean): Box => ({ width: box.width, height: Math.max(box.height - (taken ? LEGEND_HEIGHT + 4 : 0), 60) });
  const named = legendShown && data.series.length >= 2;
  let size = sized(named);
  let face = plotFace(data, type, size, measure);
  if (!named && needsUnit(data, type, face)) {
    size = sized(true);
    face = plotFace(data, type, size, measure);
  }
  return { face, size, named, unit: needsUnit(data, type, face) };
}

function axisPlot(data: ChartData, type: PlotType, box: Box, rows: number, paint: Paint, theme: ChartTheme): Html {
  const { face, size, named, unit } = printedFace(data, type, box, chartRoom(rows).legend, theme);
  const config = chartConfig(data, type, theme, () => undefined, rows, undefined, face);
  const colors = plotColors(theme, data, type);
  const series = named ? data.series.map((one, index) => ({ name: one.name, color: colors[index] ?? theme.accent })) : [];
  const legend = named || unit ? legendRow(series, unit, paint) : null;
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
  return legendRow(combo.data.series.map((series, index) => ({ name: series.name, color: colors[index] ?? theme.accent, line: combo.kinds[index] === 'line' })), money, paint);
}

export function comboBody(result: QueryResult, visual: VisualConfig, box: Box, rows: number, paint: Paint, theme: ChartTheme): Html {
  const computed = computeCombo(result, visual);
  if (!computed.ok) {
    return problemBody(computed.problem, paint);
  }
  const { combo } = computed;
  const showLegend = chartRoom(rows).legend;
  const size = { width: box.width, height: Math.max(box.height - (showLegend ? LEGEND_HEIGHT + 4 : 0), 60) };
  const narrow = size.width - AXES_WIDTH < NARROW_PLOT;
  const config = comboConfig(combo, theme, () => undefined, rows, narrow);
  return div('display:flex;flex-direction:column;gap:4px', [showLegend ? comboLegend(combo, theme, paint) : null, img(drawChart(config, size), size.width, size.height)]);
}
