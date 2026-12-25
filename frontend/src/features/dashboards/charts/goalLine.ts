import type { ChartData as ChartJsData, Plugin } from 'chart.js';

import { t } from '../../../i18n';
import type { AxisType, ChartTheme } from './chartConfig';
import { EDGE } from './foot';
import { formatMark } from './format';
import { wordFont } from './plotFace';

const DASH = [6, 4];
// A drawn chart keeps its plugins, so a goal typed over it travels with the data.
const goals = new WeakMap<object, number>();
// The goal's own line over the plot, and the short dashed stroke that ties its words to the line below.
const BAND = 24;
const KEY = 18;
const KEY_GAP = 6;

/** The data with the goal its plot is measured against, for `goalLine`. */
export function aimAt(data: ChartJsData<AxisType>, goal: number | undefined): ChartJsData<AxisType> {
  if (goal !== undefined) {
    goals.set(data, goal);
  }
  return data;
}

/** The room around a plot, with a line above it for the goal's words: on the plot they would cover a column or a line. */
export function goalRoom(room: { top?: number; bottom: number }, goal: number | undefined) {
  return goal === undefined ? room : { ...room, top: (room.top ?? 0) + BAND };
}

/** The goal's name and value, in the unit its size is read in. */
export function goalText(goal: number): string {
  return `${t('chart.goal')} ${formatMark(goal, goal)}`;
}

/**
 * A dashed line across the plot at the goal, under the lines and over the columns, and its name and value above the
 * plot beside a stroke of the same dashes. Dashes tell it from a series without its colour.
 */
export function goalLine(theme: ChartTheme): Plugin<AxisType> {
  return {
    id: 'goalLine',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea, scales: { y: axis } } = chart;
      const goal = goals.get(chart.data);
      if (axis === undefined || goal === undefined) {
        return;
      }
      const y = axis.getPixelForValue(goal);
      ctx.save();
      ctx.strokeStyle = theme.text;
      ctx.lineWidth = 1.5;
      ctx.setLineDash(DASH);
      const stroke = (from: number, to: number, height: number) => {
        ctx.beginPath();
        ctx.moveTo(from, height);
        ctx.lineTo(to, height);
        ctx.stroke();
      };
      stroke(chartArea.left, chartArea.right, y);
      const text = goalText(goal);
      ctx.font = wordFont(theme, true);
      ctx.direction = theme.dir;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const left = chartArea.left + EDGE / 2;
      const middle = theme.fontSize / 2 + 2;
      // The stroke comes before the words as they are read.
      const [words, key] = theme.dir === 'rtl' ? [left, left + ctx.measureText(text).width + KEY_GAP] : [left + KEY + KEY_GAP, left];
      stroke(key, key + KEY, middle);
      ctx.fillStyle = theme.ink;
      ctx.fillText(text, words, middle);
      ctx.restore();
    },
  };
}
