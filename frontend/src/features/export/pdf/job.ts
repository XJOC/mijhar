import type { QueryClient } from '@tanstack/react-query';

import type { DashboardFilter, DashboardView, FilterValues, Layout, Widget } from '../../../api/types';
import { joinList } from '../../../i18n/list';
import { t } from '../../../i18n';
import { isQueryCard } from '../../dashboards/cardKind';
import { readLightLook } from '../../dashboards/charts/theme';
import { saveBlob } from '../../dashboards/exportCsv';
import { appliedFilterPairs } from '../filterText';
import { cardPdfName, dashboardPdfName } from '../fileName';
import { ExportFailure } from '../failure';
import { countScope, exportScope } from '../scope';
import { buildCardDocument } from './cardDocument';
import type { PdfCard } from './cards';
import { footerBand, type PdfMeta } from './chrome';
import { buildDocument, type BuiltDocument, type PdfTab } from './document';
import { MARGIN } from './geometry';
import { readPdfColors } from './palette';
import { renderPdf } from './render';
import { fileAccess, runCards } from './runCards';
import type { ExportOutcome } from '../useExportJob';

interface Common {
  client: QueryClient;
  applied: FilterValues;
  /** Who is exporting, for the page header. */
  by: string;
  signal: AbortSignal;
}

export interface DashboardRequest extends Common {
  dashboard: Pick<DashboardView, 'id' | 'title' | 'filters' | 'tabs' | 'widgets'>;
  layout: Layout;
  /** The open tab to export alone; null takes every tab. */
  openTabId: number | null;
  onProgress: (done: number, total: number) => void;
}

export interface CardRequest extends Common {
  widget: Widget;
  filters: readonly DashboardFilter[];
}

function lostCards(cards: readonly PdfCard[]): ExportOutcome['lost'] {
  return cards.flatMap((card): ExportOutcome['lost'] => {
    const { widget, run } = card;
    if (run?.status === 'failed') {
      return [{ id: widget.id, title: widget.title, cause: run.cause }];
    }
    if (run?.status === 'ok' && run.result.truncated) {
      return [{ id: widget.id, title: widget.title, cause: t('strip.cut_at').replace('{count}', String(run.result.rows.length)) }];
    }
    return [];
  });
}

/**
 * Draws the pages and writes the file. Whatever goes wrong in the browser's own
 * drawing reads as one sentence, since the viewer can do nothing but try again.
 */
async function finish(
  build: () => BuiltDocument,
  meta: PdfMeta,
  fileName: string,
  signal: AbortSignal,
  check: ReturnType<typeof fileAccess>,
): Promise<number> {
  let file: Blob;
  let pages: number;
  try {
    const colors = readPdfColors();
    const built = build();
    const bytes = await renderPdf({ html: built.html, footer: footerBand(colors, MARGIN.left), title: meta.title, author: meta.by, signal });
    file = new Blob([bytes], { type: 'application/pdf' });
    pages = built.pages;
  } catch (error) {
    if (signal.aborted) {
      throw error;
    }
    throw new ExportFailure(t('export.render_failed'));
  }
  await check();
  signal.throwIfAborted();
  saveBlob(file, fileName);
  return pages;
}

/** The dashboard's cards in scope as a PDF: runs what has not run, draws each card, lays out the pages, downloads. */
export async function exportDashboardPdf(request: DashboardRequest): Promise<ExportOutcome> {
  const { dashboard, applied, signal } = request;
  const check = fileAccess(request.client, dashboard, signal);
  await check();
  const scope = exportScope(dashboard, request.openTabId);
  const queries = scope.flatMap((entry) => entry.widgets.filter(isQueryCard));
  request.onProgress(0, queries.length);
  const runs = await runCards(request.client, queries, applied, signal, (done) => request.onProgress(done, queries.length));
  await document.fonts.ready;
  signal.throwIfAborted();
  const tabs: PdfTab[] = scope.map((entry) => ({
    name: entry.tab?.name ?? null,
    cards: entry.widgets.map((widget) => ({ widget, run: runs.get(widget.id) ?? null })),
  }));
  const meta: PdfMeta = {
    title: dashboard.title,
    filters: appliedFilterPairs(dashboard.filters, applied, joinList),
    exportedAt: new Date(),
    by: request.by,
  };
  const build = () => buildDocument({ meta, layout: request.layout, tabs }, { colors: readPdfColors() }, readLightLook().theme);
  const fileName = dashboardPdfName(dashboard.title, request.openTabId === null ? null : (scope[0]?.tab?.name ?? null), dashboard.id);
  const pages = await finish(build, meta, fileName, signal, check);
  const { queries: cards, tabs: tabCount } = countScope(scope);
  return { fileName, pages, sheets: 0, cards, tabs: tabCount, lost: lostCards(tabs.flatMap((tab) => tab.cards)) };
}

/** One card as a PDF: the page's title is the card's, and the card takes the full width. */
export async function exportCardPdf(request: CardRequest): Promise<ExportOutcome> {
  const { widget, applied, signal } = request;
  const check = fileAccess(request.client, widget, signal);
  await check();
  const runs = await runCards(request.client, [widget], applied, signal, () => undefined);
  const run = runs.get(widget.id) ?? null;
  if (run?.status === 'failed') {
    // A file of one card that has no data would only repeat the receipt's sentence.
    throw new ExportFailure(run.cause);
  }
  await document.fonts.ready;
  signal.throwIfAborted();
  const card: PdfCard = { widget, run };
  const meta: PdfMeta = {
    title: widget.title,
    filters: appliedFilterPairs(request.filters, applied, joinList),
    exportedAt: new Date(),
    by: request.by,
  };
  const build = () => buildCardDocument(card, meta, { colors: readPdfColors() }, readLightLook().theme);
  const fileName = cardPdfName(widget.title, widget.id);
  const pages = await finish(build, meta, fileName, signal, check);
  return { fileName, pages, sheets: 0, cards: 1, tabs: 1, lost: lostCards([card]) };
}
