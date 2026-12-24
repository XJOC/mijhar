import { COLUMNS } from '../../dashboards/units';
import type { ChartTheme } from '../../dashboards/charts/chartConfig';
import { isQueryCard } from '../../dashboards/cardKind';
import type { Paint } from './bodies';
import { periodOf, printsTable, type PdfCard } from './cards';
import { compactHeader, fullHeader, type PdfMeta } from './chrome';
import { buildDocument, oldestAnswer, type BuiltDocument, type PdfInput } from './document';
import { BODY_HEIGHT, BODY_WIDTH, HEADER_COMPACT, HEADER_FULL } from './geometry';
import { div, raw, type Html } from './html';
import { chunkRows } from './plan';
import { tableBody, tableColumnsOf, TABLE_ROW } from './tableBody';
import { language } from '../../../i18n';

/** The card across the page's full width, as three board rows tall. */
function wide(card: PdfCard): PdfCard {
  return { ...card, widget: { ...card.widget, width: COLUMNS, height: 3 } };
}

function isTable(card: PdfCard): boolean {
  return isQueryCard(card.widget) && printsTable(card.widget.chart_type) && card.run?.status === 'ok' && card.run.result.rows.length > 0;
}

function tablePage(meta: PdfMeta, updatedAt: number | null, first: boolean, title: string, body: Html, paint: Paint, last: boolean): Html {
  const { colors } = paint;
  const head = first ? fullHeader({ ...meta, title }, null, colors, { ruled: true, updatedAt }) : compactHeader({ ...meta, title }, null, colors, true);
  return div(`display:flex;flex-direction:column;width:${String(BODY_WIDTH)}px;height:${String(BODY_HEIGHT)}px;overflow:hidden;${last ? '' : 'break-after:page;'}`, [head, body]);
}

/**
 * A table card's own PDF: its rows run on across pages, each page repeating
 * the column names, up to the rows the run returned.
 */
function tableDocument(card: PdfCard, meta: PdfMeta, paint: Paint): BuiltDocument {
  const result = card.run?.status === 'ok' ? card.run.result : { columns: [], rows: [], truncated: false };
  const perFirst = Math.floor((BODY_HEIGHT - HEADER_FULL) / TABLE_ROW) - 1;
  const perNext = Math.floor((BODY_HEIGHT - HEADER_COMPACT) / TABLE_ROW) - 1;
  const sizes = chunkRows(result.rows.length, perFirst, perNext);
  const columns = tableColumnsOf(result, card.widget.visual_config.money);
  const updatedAt = oldestAnswer([card]);
  let from = 0;
  const pages = sizes.map((size, index) => {
    const rows = result.rows.slice(from, from + size);
    from += size;
    return tablePage(meta, updatedAt, index === 0, card.widget.title, tableBody(columns, rows, paint.colors), paint, index === sizes.length - 1);
  });
  const wrapper = raw(`<div style="display:flex;flex-direction:column;width:100%;direction:${language.dir}">${pages.join('')}</div>`);
  return { html: wrapper, pages: pages.length };
}

/** A card's PDF: its title as the page's title, with the period its labels leave out, then the card on the full width. */
export function buildCardDocument(card: PdfCard, meta: PdfMeta, paint: Paint, theme: ChartTheme): BuiltDocument {
  const titled = { ...meta, title: card.widget.title, period: periodOf(card) };
  if (isTable(card)) {
    return tableDocument(card, meta, paint);
  }
  const input: PdfInput = { meta: titled, bare: true, layout: 'seamed', tabs: [{ name: null, cards: [wide(card)] }] };
  return buildDocument(input, paint, theme);
}
