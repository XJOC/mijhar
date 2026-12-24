import type { KpiSeries } from '../../dashboards/charts/kpiSeries';
import { namedPoints, trendFrame, trendMass, trendPath, trendPoints, type TrendFrame } from '../../dashboards/charts/trend';
import { div, raw, smart, type Html } from './html';
import type { PdfColors } from './palette';

export interface TrendPlace {
  width: number;
  height: number;
  /** On the brand's field the body is enough; on a plain card its edge is the series' colour. */
  lead: boolean;
}

export const NAME_SIZE = 11;
const NAME_WIDTH = 90;

function names(series: KpiSeries, frame: TrendFrame, measure: (text: string) => number, colors: PdfColors): Html[] {
  if (!frame.named) return [];
  const widest = Math.max(...series.points.map((point) => measure(point.shown)));
  const step = frame.width / Math.max(series.points.length - 1, 1);
  return namedPoints(series.points.length, frame, widest).map((index) =>
    div(
      `position:absolute;left:${(index * step - NAME_WIDTH / 2).toFixed(1)}px;bottom:6px;width:${String(NAME_WIDTH)}px;display:flex;justify-content:center;font-size:${String(NAME_SIZE)}px;color:${colors.ink2};white-space:nowrap`,
      smart(series.points[index]?.shown ?? ''),
    ),
  );
}

/** The whole series as a body with no axes, time running left to right, drawn as the screen's TrendLine draws it. */
export function trendBody(series: KpiSeries, place: TrendPlace, measure: (text: string) => number, colors: PdfColors): Html {
  const frame = trendFrame(place.width, place.height);
  const points = trendPoints(series.points.map((point) => point.value), frame);
  const size = `width="${frame.width.toFixed(1)}" height="${frame.height.toFixed(1)}"`;
  const body = place.lead
    ? `<path d="${trendMass(points, frame.height)}" fill="${colors.fieldMass}"/>`
    : `<path d="${trendMass(points, frame.height)}" fill="${colors.accent}" fill-opacity="0.16"/><path d="${trendPath(points)}" fill="none" stroke="${colors.accent}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  const box = `width:${frame.width.toFixed(1)}px;height:${frame.height.toFixed(1)}px`;
  const drawing = raw(`<svg ${size} viewBox="0 0 ${frame.width.toFixed(1)} ${frame.height.toFixed(1)}" style="${box}">${body}</svg>`);
  return div(`position:relative;direction:ltr;flex-shrink:0;display:flex;${box}`, [drawing, ...names(series, frame, measure, colors)]);
}
