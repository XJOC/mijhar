import { CLOCK_LOCALE, DATE_LOCALE, language, t } from '../../../i18n';
import { formatClock } from '../../dashboards/runTime';
import type { FilterPair } from '../filterText';
import { FIGURE } from './figures';
import { BLOCK_GAP, HEADER_COMPACT, HEADER_FULL } from './geometry';
import { div, fill, isolate, raw, smart, span, txt, type Html } from './html';
import type { PdfColors } from './palette';

/** What every page says about the export itself. */
export interface PdfMeta {
  title: string;
  /** On a card's own PDF, the period or year its drawing leaves out. */
  period?: string | null;
  /** The filters that were applied, in the filter bar's order. */
  filters: readonly FilterPair[];
  exportedAt: Date;
  /** Who exported; empty for an account without a name, which the page then does not mention. */
  by: string;
}

const dateFormat = new Intl.DateTimeFormat(DATE_LOCALE, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const clockFormat = new Intl.DateTimeFormat(CLOCK_LOCALE, { hour: '2-digit', minute: '2-digit' });

/** "صُدِّر الأحد 6 ديسمبر 2026، 09:34": the time kept in reading order inside the line. */
function exportedAt(at: Date): Html {
  const time = isolate(txt(clockFormat.format(at)), `${FIGURE};font-size:12.5px`);
  const when = fill(t('pdf.when'), { date: txt(dateFormat.format(at)), time });
  return fill(t('pdf.exported'), { when });
}

function filtersLine(filters: readonly FilterPair[], colors: PdfColors): Html | null {
  if (filters.length === 0) {
    return null;
  }
  const pairs = filters.map((pair) =>
    span('display:flex;gap:4px;white-space:nowrap', [span(`color:${colors.muted}`, txt(pair.label)), isolate(txt(pair.value), `color:${colors.ink}`)]),
  );
  return div(`display:flex;flex-wrap:wrap;align-items:baseline;column-gap:14px;row-gap:2px;font-size:12.5px;color:${colors.ink2};max-height:34px;overflow:hidden`, [
    span(`color:${colors.ink2};font-weight:600`, txt(t('pdf.filters'))),
    ...pairs,
  ]);
}

export interface HeaderLook {
  /** A hairline under the header: the seamed sheet's. Spaced cards are set apart by their own ground. */
  ruled: boolean;
  updatedAt: number | null;
}

function updatedLine(at: number | null): Html | null {
  return at === null ? null : div('display:flex;align-items:baseline;gap:4px', [span('', txt(t('board.updated'))), isolate(txt(formatClock(at)), FIGURE)]);
}

/**
 * The first page of a tab: the title, the tab's name, the applied filters,
 * when and by whom (docs/design/share.md, "The PDF page").
 */
export function fullHeader(meta: PdfMeta, tabName: string | null, colors: PdfColors, { ruled, updatedAt }: HeaderLook): Html {
  const rule = ruled ? `border-bottom:1px solid ${colors.seam};` : '';
  return div(`display:flex;justify-content:space-between;align-items:flex-start;gap:24px;height:${String(HEADER_FULL - BLOCK_GAP)}px;margin-bottom:${String(BLOCK_GAP)}px;${rule}`, [
    div('display:flex;flex-direction:column;gap:3px;flex:1;min-width:0', [
      div('display:flex;align-items:baseline;gap:10px', [
        div(`font-size:24px;font-weight:700;line-height:1.3;color:${colors.ink}`, txt(meta.title)),
        meta.period === undefined || meta.period === null ? null : span(`font-size:14px;color:${colors.muted}`, smart(meta.period)),
      ]),
      tabName === null ? null : div(`font-size:16px;font-weight:600;color:${colors.ink2}`, txt(tabName)),
      filtersLine(meta.filters, colors),
    ]),
    div(`display:flex;flex-direction:column;align-items:flex-end;gap:2px;font-size:12.5px;color:${colors.muted};white-space:nowrap`, [
      div('', exportedAt(meta.exportedAt)),
      meta.by === '' ? null : div('', fill(t('pdf.exported_by'), { name: txt(meta.by) })),
      updatedLine(updatedAt),
    ]),
  ]);
}

/** The pages after a tab's first: the title and the tab, in one line. */
export function compactHeader(meta: PdfMeta, tabName: string | null, colors: PdfColors, ruled: boolean): Html {
  const rule = ruled ? `border-bottom:1px solid ${colors.seam};` : '';
  return div(`display:flex;align-items:flex-start;gap:10px;height:${String(HEADER_COMPACT - BLOCK_GAP)}px;margin-bottom:${String(BLOCK_GAP)}px;${rule}font-size:13px;color:${colors.muted}`, [
    span(`font-weight:600;color:${colors.ink2}`, txt(meta.title)),
    tabName === null ? null : span('', txt(`· ${tabName}`)),
  ]);
}

/**
 * The band drawn at the foot of every page. takumi fills the two classes with
 * the page number and the page count. The band spans the whole sheet, so the
 * margins are its own padding.
 */
export function footerBand(colors: PdfColors, marginInline: number): string {
  const page = raw('<span class="pageNumber"></span>');
  const total = raw('<span class="totalPages"></span>');
  return div(
    `display:flex;width:100%;justify-content:space-between;align-items:center;padding:0 ${String(marginInline)}px;font-size:11px;color:${colors.muted};direction:${language.dir}`,
    [span('', txt(t('workspace.credit'))), span(`${FIGURE};font-size:11px`, fill(t('pdf.page_of'), { page, total }))],
  );
}
