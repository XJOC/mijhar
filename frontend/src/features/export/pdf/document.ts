import { language } from '../../../i18n';
import { leadCard } from '../../dashboards/cardKind';
import type { ChartTheme } from '../../dashboards/charts/chartConfig';
import { cardInside, type CardContext, type PdfCard } from './cards';
import { compactHeader, fullHeader, type PdfMeta } from './chrome';
import { BLOCK_GAP, BODY_HEIGHT, cellGap, COLUMNS, GROUND, HEADING_HEIGHT, ROW_HEIGHT, type BoardLayout } from './geometry';
import { div, raw, txt, type Html } from './html';
import type { Paint } from './bodies';
import { planPages, type Placed, type PlanTab, type PageBlock, type PlannedPage } from './plan';

/** One tab's cards, with how each came out. */
export interface PdfTab {
  name: string | null;
  cards: PdfCard[];
}

export interface PdfInput {
  meta: PdfMeta;
  layout: BoardLayout;
  tabs: PdfTab[];
  /** One card on a page of its own, which the page's title names. */
  bare?: boolean;
}

/** The tabs as the plan reads them: sizes and order only. */
export function planOf(tabs: readonly PdfTab[]): PlanTab[] {
  return tabs.map((tab) => ({
    name: tab.name,
    items: tab.cards.map((card) =>
      card.widget.chart_type === 'heading'
        ? { kind: 'heading' as const, id: card.widget.id }
        : { kind: 'card' as const, id: card.widget.id, cols: card.widget.width, rows: card.widget.height },
    ),
  }));
}

/** A spaced card is its own rounded sheet; a seamed one only meets its neighbours at a hairline. */
function cell(placed: Placed, inside: Html, paint: Paint, layout: BoardLayout, lead: boolean): Html {
  const { colors } = paint;
  const place = `grid-column:${String(placed.col + 1)} / span ${String(placed.cols)};grid-row:${String(placed.row + 1)} / span ${String(placed.rows)}`;
  const radius = layout === 'spaced' ? 'border-radius:18px;' : '';
  return div(`${place};display:flex;overflow:hidden;background:${lead ? colors.field : colors.panel};${radius}`, inside);
}

/** Free grid positions as blank panel cells, one per run in a row, so a seamed board shows its seams only between cells. */
function holes(cards: readonly Placed[], rows: number, paint: Paint): Html[] {
  const taken = new Set(cards.flatMap((card) => Array.from({ length: card.rows * card.cols }, (_, i) => `${String(card.row + Math.floor(i / card.cols))}:${String(card.col + (i % card.cols))}`)));
  const blanks: Html[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0, start = 0; col <= COLUMNS; col += 1) {
      if (col < COLUMNS && !taken.has(`${String(row)}:${String(col)}`)) continue;
      if (col > start) {
        blanks.push(div(`grid-column:${String(start + 1)} / span ${String(col - start)};grid-row:${String(row + 1)};background:${paint.colors.panel}`));
      }
      start = col + 1;
    }
  }
  return blanks;
}

function board(block: Extract<PageBlock, { kind: 'board' }>, byId: ReadonlyMap<number, PdfCard>, lead: number | null, ctx: CardContext): Html {
  const { layout, paint } = ctx;
  const cells = block.cards.flatMap((placed) => {
    const card = byId.get(placed.id);
    const leads = placed.id === lead;
    return card === undefined ? [] : [cell(placed, cardInside(card, ctx, leads), paint, layout, leads)];
  });
  const frame =
    layout === 'spaced'
      ? `background:${paint.colors.bg};padding:${String(GROUND)}px;border-radius:24px;`
      : `background:${paint.colors.seam};border-top:1px solid ${paint.colors.seam};border-bottom:1px solid ${paint.colors.seam};`;
  const blanks = layout === 'spaced' ? [] : holes(block.cards, block.rows, paint);
  return div(
    `display:grid;grid-template-columns:repeat(${String(COLUMNS)},1fr);grid-template-rows:repeat(${String(block.rows)},${String(ROW_HEIGHT)}px);gap:${String(cellGap(layout))}px;${frame}margin-bottom:${String(BLOCK_GAP)}px`,
    [...cells, ...blanks],
  );
}

function headingBlock(card: PdfCard | undefined, ctx: CardContext): Html {
  return div(
    `display:flex;align-items:flex-end;height:${String(HEADING_HEIGHT)}px;padding-bottom:8px;font-size:16px;font-weight:600;color:${ctx.paint.colors.ink}`,
    txt(card?.widget.body ?? ''),
  );
}

/** When the tab's answers arrived, the oldest of them, as the board's head says it once for all cards. */
export function oldestAnswer(cards: readonly PdfCard[]): number | null {
  const times = cards.flatMap((card) => (card.run?.status === 'ok' && card.run.ranAt > 0 ? [card.run.ranAt] : []));
  return times.length === 0 ? null : Math.min(...times);
}

function pageContents(page: PlannedPage, input: PdfInput, byId: ReadonlyMap<number, PdfCard>, ctx: CardContext): Html[][] {
  const details: Html[] = [];
  const sheet = { ...ctx, details };
  const tab = input.tabs[page.tab];
  const name = tab?.name ?? null;
  const cards = tab?.cards ?? [];
  const lead = leadCard(cards.map((card) => card.widget));
  const { colors } = ctx.paint;
  // No rule of its own: a seamed sheet starts with its hairline, and spaced cards stand on their ground.
  const head = page.first ? fullHeader(input.meta, name, colors, { ruled: false, updatedAt: oldestAnswer(cards) }) : compactHeader(input.meta, name, colors, false);
  const blocks = page.blocks.map((block) => (block.kind === 'heading' ? headingBlock(byId.get(block.id), ctx) : board(block, byId, lead, sheet)));
  return [[head, ...blocks], ...details.map((body) => [compactHeader(input.meta, name, colors, false), body])];
}

export interface BuiltDocument {
  html: Html;
  pages: number;
}

/** The whole document as one piece of HTML: a block per page, each ending in a page break. */
export function buildDocument(input: PdfInput, paint: Paint, theme: ChartTheme): BuiltDocument {
  const ctx: CardContext = { paint, theme, layout: input.layout, bare: input.bare === true };
  const pages = planPages(planOf(input.tabs), input.layout);
  const byId = new Map(input.tabs.flatMap((tab) => tab.cards).map((card) => [card.widget.id, card]));
  const sheets = pages.flatMap((page) => pageContents(page, input, byId, ctx));
  const html = sheets.map((parts, index) => {
    const end = index === sheets.length - 1 ? '' : 'break-after:page;';
    return div(`display:flex;flex-direction:column;width:100%;height:${String(BODY_HEIGHT)}px;overflow:hidden;${end}`, parts);
  }).join('');
  const wrapper = raw(`<div style="display:flex;flex-direction:column;width:100%;direction:${language.dir};color:${paint.colors.ink}">${html}</div>`);
  return { html: wrapper, pages: sheets.length };
}
