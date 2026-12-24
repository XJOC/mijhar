import type { ChartConfiguration, Plugin } from 'chart.js';

import { withAlpha, type ChartTheme } from './chartConfig';
import type { ChartData } from './chartData';
import { drillOptions, type ChartDrill } from './chartDrill';
import { NUMBER_LOCALE } from './format';
import { isSmallPie, plotColors } from './palette';
import { htmlTooltip, type OnTip } from './tooltip';

/** The share of the pie's radius left empty, where the total is written. */
export const RING_CUTOUT = 0.62;

/**
 * Tells the HTML total where the ring is. The names sit beside the canvas, not
 * in it, so the ring is centred in the canvas's parent; the variables still come
 * from the layout pass of Chart.js, which knows the ring's size and its border.
 */
const ringMiddle: Plugin<'pie'> = {
  id: 'ringMiddle',
  afterLayout(chart) {
    const { top, bottom, left, right } = chart.chartArea;
    const host = chart.canvas.parentElement;
    if (host === null) {
      return;
    }
    host.style.setProperty('--ring-cy', `${(top + bottom) / 2}px`);
    host.style.setProperty('--ring-d', `${Math.min(right - left, bottom - top) * RING_CUTOUT}px`);
  },
};

// A slice beside the lit one shows through at 55%.
const DIMMED_SLICE = '8c';

export function pieConfig(data: ChartData, theme: ChartTheme, onTip: OnTip, drill?: ChartDrill): ChartConfiguration<'pie'> {
  const series = data.series[0];
  const lit = drill?.lit ?? null;
  const colors = plotColors(theme, data, 'pie', lit);
  return {
    type: 'pie',
    data: {
      labels: data.shown,
      datasets: [
        {
          label: series?.name,
          // A pie has no gaps: a NULL slice has no size, and its label stays in the legend.
          data: (series?.values ?? []).map((value) => value ?? 0),
          // A small pie already gives the lit slice the only colour.
          backgroundColor: isSmallPie(theme, data) ? colors : colors.map((color, index) => (lit === null || index === lit ? color : withAlpha(color, DIMMED_SLICE))),
          borderColor: theme.panel,
          borderWidth: 3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      locale: NUMBER_LOCALE,
      cutout: `${RING_CUTOUT * 100}%`,
      ...drillOptions(drill, true),
      plugins: {
        // The names are drawn by the card as HTML, with each slice's share.
        legend: { display: false },
        tooltip: htmlTooltip(onTip, true),
      },
    },
    plugins: [ringMiddle],
  };
}
