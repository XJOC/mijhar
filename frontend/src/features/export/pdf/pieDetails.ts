import { t } from '../../../i18n';
import type { Paint } from './bodies';
import { figure } from './figures';
import { BODY_HEIGHT, HEADER_COMPACT } from './geometry';
import { div, smart, txt, type Html } from './html';
import { sliceLine, type PrintedPie, type Slice } from './pie';
import { chunkRows } from './plan';

const TITLE_HEIGHT = 50;
const ROW = 25;
const ROWS = Math.floor((BODY_HEIGHT - HEADER_COMPACT - TITLE_HEIGHT) / ROW);

function heading(title: string, pie: PrintedPie, paint: Paint): Html {
  const { colors } = paint;
  return div(`display:flex;height:${String(TITLE_HEIGHT)}px;align-items:center;gap:12px`, [
    div('flex:1;min-width:0;overflow:hidden;white-space:nowrap;font-size:17px;font-weight:600', smart(title)),
    ...(pie.total === null ? [] : [div(`font-size:13px;color:${colors.muted}`, txt(t('chart.pie_total'))), figure(pie.total, pie.money, colors.ink, 17, 700)]),
  ]);
}

function column(rows: Slice[], paint: Paint): Html {
  const lines = rows.map((row, index) => {
    const fill = index % 2 === 0 ? paint.colors.panel2 : paint.colors.panel;
    return div(`display:flex;padding:0 8px;background:${fill};height:${String(ROW)}px`, sliceLine(row, ROW, paint));
  });
  return div('display:flex;flex-direction:column;flex:1;min-width:0', lines);
}

/** Repeat the complete key in reading order so the figures can be compared on the same page. */
export function pieDetails(title: string, pie: PrintedPie, paint: Paint): Html[] {
  const wide = pie.slices.some((slice) => slice.name.length + slice.value.length > 44);
  const capacity = wide ? ROWS : 2 * ROWS;
  let start = 0;
  return chunkRows(pie.slices.length, capacity, capacity).map((size) => {
    const rows = pie.slices.slice(start, start + size);
    start += size;
    const split = size > ROWS ? Math.ceil(size / 2) : size;
    return div('display:flex;flex-direction:column;width:100%', [
      heading(title, pie, paint),
      div('display:flex;gap:40px;width:100%', [
        column(rows.slice(0, split), paint),
        split < size ? column(rows.slice(split), paint) : null,
      ]),
    ]);
  });
}
