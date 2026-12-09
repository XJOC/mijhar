import type { QueryResult, VisualConfig } from '../../../api/types';
import { toChartData, type ChartData, type PlotType } from '../../dashboards/charts/chartData';
import { chartConfig, chartRoom, pieNames as pieNamesFor, type ChartTheme, type PieNames, type PlotConfig } from '../../dashboards/charts/chartConfig';
import { computeCombo, type Combo } from '../../dashboards/charts/combo';
import { comboConfig, NARROW_PLOT } from '../../dashboards/charts/comboConfig';
import { formatFixed } from '../../dashboards/charts/format';
import { plotColors } from '../../dashboards/charts/palette';
import { pieShares } from '../../dashboards/charts/pieSum';
import { Chart } from '../../dashboards/charts/register';
import { problemBody, type Box, type Paint } from './bodies';
import { div, img, isolate, smart, span, txt, type Html } from './html';
import { riyalMark } from './riyal';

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

function legendRow(items: readonly { name: string; color: string; line?: boolean }[], money: boolean, paint: Paint): Html {
  return div(`display:flex;align-items:center;justify-content:space-between;height:${String(LEGEND_HEIGHT)}px;font-size:11px;color:${paint.colors.ink2}`, [
    div(
      'display:flex;gap:12px',
      items.map((item) => div('display:flex;align-items:center;gap:5px', [swatch(item.color, item.line === true), span('', smart(item.name))])),
    ),
    money ? riyalMark(paint.colors.muted, 11) : null,
  ]);
}

function axisPlot(data: ChartData, type: PlotType, config: PlotConfig, box: Box, rows: number, paint: Paint, theme: ChartTheme): Html {
  const showLegend = chartRoom(rows).legend;
  const money = data.series.length > 0 && data.series.every((series) => series.money);
  const colors = plotColors(theme, data, type);
  const named = data.series.length >= 2;
  const legend = showLegend && (named || money) ? legendRow(named ? data.series.map((series, index) => ({ name: series.name, color: colors[index] ?? theme.accent })) : [], money, paint) : null;
  const height = box.height - (legend === null ? 0 : LEGEND_HEIGHT + 4);
  const size = { width: box.width, height: Math.max(height, 60) };
  return div('display:flex;flex-direction:column;gap:4px', [legend, img(drawChart(config, size), size.width, size.height)]);
}

function pieNames(data: ChartData, colors: readonly string[], height: number, paint: Paint): Html {
  const first = data.series[0];
  const shares = pieShares(data);
  const mono = "font-family:'JetBrains Mono';font-size:11px";
  const rows = data.shown.slice(0, Math.max(Math.floor(height / 22), 1)).map((name, index) =>
    div('display:flex;align-items:center;gap:8px;height:22px;width:100%;font-size:12px', [
      swatch(colors[index] ?? paint.colors.prev, false),
      div(`display:flex;flex:1;min-width:0;color:${paint.colors.ink2};overflow:hidden;white-space:nowrap`, smart(name)),
      div(`display:flex;${mono};color:${paint.colors.ink}`, isolate(txt(formatFixed(first?.values[index] ?? 0, first?.decimals ?? null)))),
      div(`display:flex;width:46px;justify-content:flex-end;${mono};color:${paint.colors.muted}`, isolate(txt(shares[index] ?? ''))),
    ]),
  );
  return div('display:flex;flex-direction:column;flex:1;min-width:0', rows);
}

function piePlot(data: ChartData, config: PlotConfig, box: Box, names: PieNames, paint: Paint, theme: ChartTheme): Html {
  const colors = plotColors(theme, data, 'pie');
  if (names === 'side') {
    const side = Math.floor(Math.min(box.height, box.width * 0.45));
    return div('display:flex;align-items:center;gap:16px;width:100%;min-width:0', [img(drawChart(config, { width: side, height: side }), side, side), pieNames(data, colors, box.height, paint)]);
  }
  const room = names === 'below' ? Math.floor(box.height * 0.6) : box.height;
  const side = Math.floor(Math.min(room, box.width));
  return div('display:flex;flex-direction:column;align-items:center;gap:8px;width:100%', [img(drawChart(config, { width: side, height: side }), side, side), names === 'below' ? pieNames(data, colors, box.height - side, paint) : null]);
}

/** Line, bar, area and pie cards: Chart.js draws the plot into an image, the legend is written beside it. */
export function plotBody(type: PlotType, result: QueryResult, visual: VisualConfig, box: Box, size: { cols: number; rows: number }, paint: Paint, theme: ChartTheme): Html {
  const checked = toChartData(result, visual, type);
  if (!checked.ok) {
    return problemBody(checked.problem, paint);
  }
  const config = chartConfig(checked.data, type, theme, () => undefined, size.rows);
  return type === 'pie' ? piePlot(checked.data, config, box, pieNamesFor(size.cols, size.rows), paint, theme) : axisPlot(checked.data, type, config, box, size.rows, paint, theme);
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
