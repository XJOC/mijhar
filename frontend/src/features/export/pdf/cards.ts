import type { ChartType, QueryResult, TableColumn, Widget } from '../../../api/types';
import { t } from '../../../i18n';
import { isQueryCard, type QueryWidget } from '../../dashboards/cardKind';
import { drawsBarList } from '../../dashboards/charts/barLayout';
import type { ChartTheme } from '../../dashboards/charts/chartConfig';
import { formatNumber } from '../../dashboards/charts/format';
import { formatRunTime } from '../../dashboards/runTime';
import { barsBody, funnelBody, gaugeBody, kpiBody, kpiSeriesBody, progressBody, sentence, tableBody, TABLE_ROW, type Box, type Paint } from './bodies';
import { cardHeight, cardWidth, type BoardLayout } from './geometry';
import { div, isolate, smart, span, txt, type Html } from './html';
import { comboBody, plotBody } from './plots';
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
  /** Collected while drawing one sheet, then placed before the next board page. */
  details?: Html[];
}

const PAD_X = 14;
const PAD_TOP = 12;
const PAD_BOTTOM = 12;
const HEAD = 22;
const NOTE = 18;

function mono(): string {
  return "font-family:'JetBrains Mono'";
}

function header(card: PdfCard, ctx: CardContext): Html {
  const { colors } = ctx.paint;
  const run = card.run;
  const stamp =
    run?.status === 'ok'
      ? span(`font-size:11px;color:${colors.muted};white-space:nowrap`, [txt(`${t('widget.last_run')} `), isolate(txt(formatRunTime(run.ranAt)), `${mono()};font-size:10.5px`)])
      : null;
  const cut =
    run?.status === 'ok' && run.result.truncated
      ? span(`font-size:10.5px;color:${colors.muted};border:1px solid ${colors.seamStrong};border-radius:3px;padding:1px 6px`, txt(t('widget.truncated')))
      : null;
  return div(`display:flex;align-items:center;gap:8px;height:${String(HEAD)}px`, [
    div(`display:flex;flex:1;min-width:0;overflow:hidden;white-space:nowrap;font-size:13.5px;font-weight:600;color:${colors.ink}`, smart(card.widget.title)),
    cut,
    stamp,
  ]);
}

/** The column settings a printed table follows. Only a table card has them for its columns; a pivot keeps names for its levels there. */
export function printedColumns({ chart_type, visual_config }: Pick<Widget, 'chart_type' | 'visual_config'>): readonly TableColumn[] | undefined {
  return chart_type === 'table' ? visual_config.table_columns : undefined;
}

/** The table as far as the card's height lets it go, with a line under it when rows are left out. */
function tableCard(widget: QueryWidget, result: QueryResult, box: Box, paint: Paint): Html {
  const fit = Math.max(Math.floor((box.height - NOTE - TABLE_ROW) / TABLE_ROW), 1);
  const shown = result.rows.slice(0, fit);
  const left = result.rows.length - shown.length;
  const note =
    left > 0
      ? div(`font-size:11px;color:${paint.colors.muted};padding-top:4px`, txt(t('pdf.table_note').replace('{shown}', formatNumber(shown.length)).replace('{total}', formatNumber(result.rows.length))))
      : null;
  return div('display:flex;flex-direction:column', [tableBody(result.columns, shown, paint.colors, printedColumns(widget)), note]);
}

type TableType = 'table' | 'pivot' | 'sankey' | 'map' | 'waterfall';

/** Preserve the source order and both dimensions when a chart has no print renderer. */
export function printsTable(type: ChartType): type is TableType {
  return type === 'table' || type === 'pivot' || type === 'sankey' || type === 'map' || type === 'waterfall';
}

function queryBody(widget: QueryWidget, result: QueryResult, box: Box, ctx: CardContext): Html {
  const { visual_config: visual, height: rows } = widget;
  const type = widget.chart_type;
  if (result.rows.length === 0) {
    return sentence(t(result.truncated ? 'result.first_row_too_large' : 'result.empty'), ctx.paint.colors.muted);
  }
  if (printsTable(type)) return tableCard(widget, result, box, ctx.paint);
  switch (type) {
    case 'kpi':
      return visual.kpi_mode === 'series' ? kpiSeriesBody(result, visual, ctx.paint) : kpiBody(result, visual, ctx.paint);
    case 'hbar':
      return barsBody(result, visual, box, ctx.paint);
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
      return type === 'bar' && drawsBarList(type, visual, result) ? barsBody(result, visual, box, ctx.paint) : plotBody(type, result, visual, box, widget, ctx);
  }
}

/** The inside of one cell: the title and when it ran, and the card's drawing, its text, or why it has none. */
export function cardInside(card: PdfCard, ctx: CardContext): Html {
  const { widget } = card;
  const width = cardWidth(widget.width, ctx.layout);
  const height = cardHeight(widget.height, ctx.layout);
  const box = { width: width - PAD_X * 2, height: height - PAD_TOP - PAD_BOTTOM - HEAD - 6 };
  const frame = (children: readonly (Html | null)[], gap: number) =>
    div(`display:flex;flex-direction:column;gap:${String(gap)}px;width:100%;height:100%;padding:${String(PAD_TOP)}px ${String(PAD_X)}px ${String(PAD_BOTTOM)}px;overflow:hidden`, children);
  if (!isQueryCard(widget)) {
    return frame([textBody(widget.body ?? '', ctx.paint.colors)], 0);
  }
  const { run } = card;
  const body = run?.status === 'ok' ? queryBody(widget, run.result, box, ctx) : sentence(run?.cause ?? t('errors.unknown'), ctx.paint.colors.ink2);
  return frame([header(card, ctx), body], 6);
}
