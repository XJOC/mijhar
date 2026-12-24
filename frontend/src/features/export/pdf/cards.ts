import type { ChartType, QueryResult, Widget } from '../../../api/types';
import { t } from '../../../i18n';
import { isQueryCard, type QueryWidget } from '../../dashboards/cardKind';
import { drawsBarList } from '../../dashboards/charts/barLayout';
import type { ChartTheme } from '../../dashboards/charts/chartConfig';
import { formatNumber } from '../../dashboards/charts/format';
import { wordWidth } from '../../dashboards/charts/plotFace';
import { headerPeriod } from '../../dashboards/headerPeriod';
import { barsBody, funnelBody } from './barBodies';
import { gaugeBody, progressBody, sentence, type Box, type Paint } from './bodies';
import { cardHeight, cardWidth, type BoardLayout } from './geometry';
import { div, smart, span, txt, type Html } from './html';
import { kpiBody, kpiSeriesBody, type FigureRoom } from './kpiBodies';
import { onFieldColors } from './palette';
import { comboBody, plotBody } from './plots';
import { tableBody, tableColumnsOf, TABLE_ROW } from './tableBody';
import { NAME_SIZE } from './trendBody';
import { textBody } from './textBody';

/** How a query card came out: its result, or the sentence that says why it has none. */
export type CardRun = { status: 'ok'; result: QueryResult; ranAt: number } | { status: 'failed'; cause: string };

export interface PdfCard {
  widget: Widget;
  /** Null for a text or heading card, which never runs. */
  run: CardRun | null;
}

export interface CardContext {
  paint: Paint;
  theme: ChartTheme;
  layout: BoardLayout;
  /** A card on a page of its own: the page's title already names it. */
  bare?: boolean;
  /** Collected while drawing one sheet, then placed before the next board page. */
  details?: Html[];
}

const PAD_X = 16;
const PAD_TOP = 12;
const PAD_BOTTOM = 14;
const HEAD = 22;
const NOTE = 18;

/** The period or year a card's drawing leaves out of its own labels, which its header has to say. */
export function periodOf({ widget, run }: PdfCard): string | null {
  return isQueryCard(widget) && run?.status === 'ok' ? headerPeriod(widget.chart_type, widget.visual_config, run.result) : null;
}

/** The title with its period, and how complete the result is; on a card's own page only the latter is left to say. */
function header(card: PdfCard, ctx: CardContext): Html | null {
  const { colors } = ctx.paint;
  const { widget, run } = card;
  const bare = ctx.bare === true;
  const period = bare ? null : periodOf(card);
  const cut =
    run?.status === 'ok' && run.result.truncated
      ? span(`font-size:10.5px;color:${colors.muted};border:1px solid ${colors.seamStrong};border-radius:5px;padding:1px 6px`, txt(t('widget.truncated')))
      : null;
  if (bare && cut === null) return null;
  return div(`display:flex;align-items:center;gap:8px;height:${String(HEAD)}px`, [
    bare ? null : div(`display:flex;min-width:0;overflow:hidden;white-space:nowrap;font-size:13.5px;font-weight:500;color:${colors.ink2}`, smart(widget.title)),
    period === null ? null : span(`font-size:12px;color:${colors.muted};white-space:nowrap`, smart(period)),
    div('display:flex;flex:1'),
    cut,
  ]);
}

/** The table as far as the card's height lets it go, with a line under it when rows are left out. */
function tableCard(result: QueryResult, money: readonly string[], box: Box, paint: Paint): Html {
  const fit = Math.max(Math.floor((box.height - NOTE - TABLE_ROW) / TABLE_ROW), 1);
  const shown = result.rows.slice(0, fit);
  const left = result.rows.length - shown.length;
  const note =
    left > 0
      ? div(`font-size:11px;color:${paint.colors.muted};padding-top:4px`, txt(t('pdf.table_note').replace('{shown}', formatNumber(shown.length)).replace('{total}', formatNumber(result.rows.length))))
      : null;
  return div('display:flex;flex-direction:column', [tableBody(tableColumnsOf(result, money), shown, paint.colors), note]);
}

type TableType = 'table' | 'pivot' | 'sankey' | 'map' | 'waterfall';

/** Preserve the source order and both dimensions when a chart has no print renderer. */
export function printsTable(type: ChartType): type is TableType {
  return type === 'table' || type === 'pivot' || type === 'sankey' || type === 'map' || type === 'waterfall';
}

function figureRoom(widget: QueryWidget, box: Box, lead: boolean, ctx: CardContext): FigureRoom {
  const measure = (text: string) => wordWidth({ ...ctx.theme, fontSize: NAME_SIZE })(text, false);
  return { ...box, rows: widget.height, bleed: { x: PAD_X, bottom: PAD_BOTTOM }, lead, measure };
}

function queryBody(widget: QueryWidget, result: QueryResult, box: Box, ctx: CardContext, lead: boolean): Html {
  const { visual_config: visual, height: rows } = widget;
  const type = widget.chart_type;
  if (result.rows.length === 0) {
    return sentence(t(result.truncated ? 'result.first_row_too_large' : 'result.empty'), ctx.paint.colors.muted);
  }
  if (printsTable(type)) return tableCard(result, visual.money, box, ctx.paint);
  switch (type) {
    case 'kpi': {
      const draw = visual.kpi_mode === 'series' ? kpiSeriesBody : kpiBody;
      return draw(result, visual, figureRoom(widget, box, lead, ctx), ctx.paint);
    }
    case 'hbar':
      return barsBody(result, visual, box, ctx.paint, rows);
    case 'funnel':
      return funnelBody(result, visual, box, ctx.paint);
    case 'progress':
      return progressBody(result, visual, ctx.paint);
    case 'gauge':
      return gaugeBody(result, visual, ctx.paint);
    case 'combo':
      return comboBody(result, visual, box, rows, ctx.paint, ctx.theme);
    case 'line':
    case 'bar':
    case 'area':
    case 'pie':
      return type === 'bar' && drawsBarList(type, visual, result) ? barsBody(result, visual, box, ctx.paint, rows) : plotBody(type, result, visual, box, widget, ctx);
  }
}

/**
 * The inside of one cell: the title, and the card's drawing, its text, or why it has none. The board's first number
 * (`lead`) stands on the brand's colour, so it is drawn in the field's ink.
 */
export function cardInside(card: PdfCard, ctx: CardContext, lead = false): Html {
  const { widget } = card;
  const width = cardWidth(widget.width, ctx.layout);
  const height = cardHeight(widget.height, ctx.layout);
  const sheet = lead ? { ...ctx, paint: { colors: onFieldColors(ctx.paint.colors) } } : ctx;
  const head = header(card, sheet);
  const box = { width: width - PAD_X * 2, height: height - PAD_TOP - PAD_BOTTOM - (head === null ? 0 : HEAD + 6) };
  const frame = (children: readonly (Html | null)[], gap: number) =>
    div(`display:flex;flex-direction:column;gap:${String(gap)}px;width:100%;height:100%;padding:${String(PAD_TOP)}px ${String(PAD_X)}px ${String(PAD_BOTTOM)}px;overflow:hidden`, children);
  if (!isQueryCard(widget)) {
    return frame([textBody(widget.body ?? '', sheet.paint.colors)], 0);
  }
  const { run } = card;
  const body = run?.status === 'ok' ? queryBody(widget, run.result, box, sheet, lead) : sentence(run?.cause ?? t('errors.unknown'), sheet.paint.colors.ink2);
  return frame([head, body], 6);
}
