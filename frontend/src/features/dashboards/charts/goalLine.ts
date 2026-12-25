import type { Plugin } from 'chart.js';

import { t } from '../../../i18n';
import type { AxisType, ChartTheme } from './chartConfig';
import { EDGE } from './foot';
import { formatMark } from './format';
import { wordFont } from './plotFace';

const DASH = [6, 4];
const PADDING = 4;

/** The goal's name and value, in the unit its size is read in. */
export function goalText(goal: number): string {
  return `${t('chart.goal')} ${formatMark(goal, goal)}`;
}

/**
 * A dashed line across the plot at the goal, under the lines and over the columns, with its name and value where the
 * plot starts. Dashes tell it from a series without its colour.
 */
export function goalLine(theme: ChartTheme, goal: number): Plugin<AxisType> {
  const text = goalText(goal);
  return {
    id: 'goalLine',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea, scales: { y: axis } } = chart;
      if (axis === undefined) {
        return;
      }
      const y = axis.getPixelForValue(goal);
      ctx.save();
      ctx.strokeStyle = theme.text;
      ctx.lineWidth = 1.5;
      ctx.setLineDash(DASH);
      ctx.beginPath();
      ctx.moveTo(chartArea.left, y);
      ctx.lineTo(chartArea.right, y);
      ctx.stroke();
      ctx.font = wordFont(theme, true);
      ctx.direction = theme.dir;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const width = ctx.measureText(text).width;
      const left = chartArea.left + EDGE / 2;
      const above = y - theme.fontSize;
      const middle = above - theme.fontSize / 2 < 0 ? y + theme.fontSize : above;
      ctx.fillStyle = theme.panel;
      ctx.fillRect(left - PADDING, middle - theme.fontSize / 2 - 2, width + 2 * PADDING, theme.fontSize + 4);
      ctx.fillStyle = theme.ink;
      ctx.fillText(text, left, middle);
      ctx.restore();
    },
  };
}
