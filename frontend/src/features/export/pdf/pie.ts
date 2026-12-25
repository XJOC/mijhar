import { t } from '../../../i18n';
import { addsUp } from '../../dashboards/charts/addsUp';
import type { ChartData } from '../../dashboards/charts/chartData';
import { figureText } from '../../dashboards/charts/figure';
import { figureEm } from '../../dashboards/charts/figureWidth';
import { formatFixed } from '../../dashboards/charts/format';
import { RING_CUTOUT } from '../../dashboards/charts/pieConfig';
import { pieShares, pieSum } from '../../dashboards/charts/pieSum';
import type { Box, Paint } from './bodies';
import { FIGURE, figure } from './figures';
import { div, img, isolate, smart, txt, type Html } from './html';

const MIN_ROW = 18;
const MAX_ROW = 22;
// Beside the ring the key stays this narrow, as on screen, so a share is never read across a gap from its name.
const KEY_WIDTH = 360;

export interface Slice {
  name: string;
  color: string;
  value: string;
  share: string;
}

export function printedPie(data: ChartData, colors: readonly string[]) {
  const [series] = data.series;
  const shares = pieShares(data);
  const slices = data.shown.map((name, index): Slice => ({
    name,
    color: colors[index] ?? '',
    value: figureText(series, index) ?? t('value.null'),
    share: shares[index] ?? '',
  }));
  return {
    /** Null when the slices' values make none. */
    total: addsUp(series?.name ?? '') ? formatFixed(pieSum(data) ?? 0, series?.decimals ?? null) : null,
    money: series?.money === true,
    other: data.other,
    slices,
  };
}

export type PrintedPie = ReturnType<typeof printedPie>;

/** A crowded list keeps the combined slice next to the ring, including when it is the only row that fits. */
export function pieLayout(box: Box, pie: PrintedPie) {
  const beside = box.width >= 340;
  const gap = beside ? 16 : 6;
  // On a narrow card, reclaim a little ring height if that fits the entire legend.
  const remaining = box.height - gap - 4 - pie.slices.length * MIN_ROW;
  const stacked = Math.min(box.width, box.height * 0.56);
  const compact = remaining >= box.height * 0.43 ? Math.min(remaining, stacked) : stacked;
  const side = Math.floor(beside ? Math.min(box.width * 0.45, box.height) : compact);
  const height = Math.floor(box.height - (beside ? 0 : side + gap)) - 4;
  const { slices } = pie;
  const width = beside ? Math.min(box.width - side - gap, KEY_WIDTH) : box.width;
  // Allow for the swatch, gaps, share and the value before estimating the label's room.
  const crowded = slices.some(({ name, value }) => name.length * 7 + value.length * 6.6 + 84 > width);
  const overflow = slices.length * MIN_ROW > height || crowded;
  const room = height - (overflow ? MIN_ROW : 0);
  const count = Math.max(0, Math.min(slices.length, Math.floor(room / MIN_ROW)));
  const rowHeight = Math.min(MAX_ROW, Math.floor(room / Math.max(count, 1)));
  const shown = slices.slice(0, count);
  const last = slices.at(-1);
  if (overflow && pie.other && last && count > 0) shown[count - 1] = last;
  return { beside, gap, side, rowHeight, shown, overflow };
}

/** Real PDF text inside the ring, scaled to its hole including the currency glyph. */
function ring(src: string, side: number, pie: PrintedPie, { colors }: Paint): Html {
  const square = `width:${String(side)}px;height:${String(side)}px`;
  if (pie.total === null) {
    return div(`flex-shrink:0;${square}`, img(src, side, side));
  }
  const hole = side * RING_CUTOUT;
  const size = Math.min(26, Math.floor((hole * 0.84) / figureEm(pie.total, '', pie.money)));
  const centre = div(`position:absolute;inset:0;${square};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px`, [
    figure(pie.total, pie.money, colors.ink, size, 700),
    div(`font-size:${side < 120 ? '9' : '11'}px;color:${colors.muted}`, txt(t('chart.pie_total'))),
  ]);
  return div(`position:relative;flex-shrink:0;${square}`, [img(src, side, side), centre]);
}

export function sliceLine(slice: Slice, height: number, { colors }: Paint): Html {
  const font = height >= 24 ? 13 : 11;
  const row = `display:flex;align-items:center;gap:7px;height:${String(height)}px;width:100%;font-size:${String(font + 1)}px`;
  return div(row, [
    div(`width:9px;height:9px;border-radius:2px;flex-shrink:0;background:${slice.color}`),
    div(`display:flex;flex:1;min-width:0;color:${colors.ink2};overflow:hidden;white-space:nowrap`, smart(slice.name)),
    div(`display:flex;${FIGURE};font-size:${String(font + 0.5)}px;font-weight:600;color:${colors.ink}`, isolate(txt(slice.value))),
    div(`display:flex;width:${String(font * 4.5)}px;justify-content:flex-end;${FIGURE};font-size:${String(font)}px;color:${colors.muted}`, isolate(txt(slice.share))),
  ]);
}

export function pieMarkup(src: string, pie: PrintedPie, layout: ReturnType<typeof pieLayout>, paint: Paint): Html {
  const { beside, side, shown, gap, rowHeight } = layout;
  const rows = shown.map((slice) => sliceLine(slice, rowHeight, paint));
  if (layout.overflow) {
    rows.push(div(`height:${String(MIN_ROW)}px;font-size:11px;color:${paint.colors.muted}`, txt(t('pdf.pie_details'))));
  }
  const list = div(`display:flex;flex-direction:column;${beside ? `flex:1;min-width:0;max-width:${String(KEY_WIDTH)}px` : 'width:100%'}`, rows);
  const style = `display:flex;flex-direction:${beside ? 'row' : 'column'};align-items:center;justify-content:center;gap:${String(gap)}px;width:100%;min-width:0`;
  return div(style, [ring(src, side, pie, paint), list]);
}
