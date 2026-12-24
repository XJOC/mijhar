import type { Plugin } from 'chart.js';

import type { AxisType } from './chartConfig';

/** The 1px vertical line under the pointer on line and area charts (DESIGN.md, Line chart). */
export function crosshair(color: string): Plugin<AxisType> {
  return {
    id: 'crosshair',
    afterDatasetsDraw(chart) {
      const active = chart.tooltip?.getActiveElements()[0];
      if (active === undefined) {
        return;
      }
      const { ctx, chartArea } = chart;
      const x = Math.round(active.element.x) + 0.5;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, chartArea.top);
      ctx.lineTo(x, chartArea.bottom);
      ctx.stroke();
      ctx.restore();
    },
  };
}

// The mark that is not kept shows through at 55%: the veil is the panel colour at this alpha.
export const DIMMED_ALPHA = '73';

/**
 * Under the pointer, or at the lit mark when the pointer is away, one row of
 * bars stays whole and every other bar is veiled with the panel colour.
 */
export function dimOthers(color: string, lit: number | null): Plugin<AxisType> {
  return {
    id: 'dimOthers',
    afterDatasetDraw(chart, args) {
      const keep = chart.tooltip?.getActiveElements()[0]?.index ?? lit;
      if (keep === null || args.meta.type !== 'bar') {
        return;
      }
      const { ctx } = chart;
      ctx.save();
      ctx.fillStyle = color;
      args.meta.data.forEach((bar, index) => {
        if (index !== keep) {
          const { x, y, base, width } = bar.getProps(['x', 'y', 'base', 'width'], true);
          ctx.beginPath();
          ctx.roundRect(x - width / 2, Math.min(y, base), width, Math.abs(base - y), [3, 3, 0, 0]);
          ctx.fill();
        }
      });
      ctx.restore();
    },
  };
}

/** The point a filter holds, kept as the 9px dot a hovered point shows. */
export function litPoint(color: string, ring: string, lit: number | null): Plugin<AxisType> {
  return {
    id: 'litPoint',
    afterDatasetsDraw(chart) {
      const point = lit === null ? undefined : chart.getDatasetMeta(0).data[lit];
      if (point === undefined) {
        return;
      }
      const { ctx } = chart;
      ctx.save();
      ctx.beginPath();
      ctx.arc(point.x, point.y, 4.5, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = ring;
      ctx.stroke();
      ctx.restore();
    },
  };
}
