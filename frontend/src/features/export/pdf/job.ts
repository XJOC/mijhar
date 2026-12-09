import type { QueryClient } from '@tanstack/react-query';

import type { DashboardView, FilterValues, Widget } from '../../../api/types';
import { joinList } from '../../../i18n/list';
import { t } from '../../../i18n';
import { isQueryCard } from '../../dashboards/cardKind';
import { readLightLook } from '../../dashboards/charts/theme';
import { saveBlob } from '../../dashboards/exportCsv';
import { appliedFilterPairs } from '../filterText';
import { cardPdfName, dashboardPdfName } from '../fileName';
import { countScope, exportScope } from '../scope';
import { buildCardDocument } from './cardDocument';
import type { PdfCard } from './cards';
import { footerBand, type PdfMeta } from './chrome';
import { buildDocument, type BuiltDocument, type PdfTab } from './document';
import { MARGIN } from './geometry';
import { readPdfColors } from './palette';
import { renderPdf } from './render';
import { runCards } from './runCards';

/** A card the file does not show as it should be: it failed, or its rows were cut. */
export interface LostCard {
  id: number;
  title: string;
  cause: string;
}

export interface ExportOutcome {
  fileName: string;
  pages: number;
  /** Query cards in the file, and the tabs they sit in. */
  cards: number;
  tabs: number;
  lost: LostCard[];
}

interface Common {
  client: QueryClient;
  applied: FilterValues;
  /** Who is exporting, for the page header. */
  by: string;
  signal: AbortSignal;
}

export interface DashboardRequest extends Common {
  dashboard: Pick<DashboardView, 'id' | 'title' | 'layout' | 'filters' | 'tabs' | 'widgets'>;
  /** The open tab to export alone; null takes every tab. */
  openTabId: number | null;
  onProgress: (done: number, total: number) => void;
}

export interface CardRequest extends Common {
  widget: Widget;
  filters: DashboardView['filters'];
}

function lostCards(cards: readonly PdfCard[]): LostCard[] {
  return cards.flatMap((card): LostCard[] => {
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

async function finish(built: BuiltDocument, meta: PdfMeta, fileName: string, signal: AbortSignal): Promise<void> {
  const colors = readPdfColors();
  const bytes = await renderPdf({ html: built.html, footer: footerBand(colors, MARGIN.left), title: meta.title, author: meta.by, signal });
  saveBlob(new Blob([bytes], { type: 'application/pdf' }), fileName);
}

/** The dashboard's cards in scope as a PDF: runs what has not run, draws each card, lays out the pages, downloads. */
export async function exportDashboardPdf(request: DashboardRequest): Promise<ExportOutcome> {
  const { dashboard, applied, signal } = request;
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
  const paint = { colors: readPdfColors() };
  const built = buildDocument({ meta, layout: dashboard.layout, tabs }, paint, readLightLook().theme);
  const fileName = dashboardPdfName(dashboard.title, request.openTabId === null ? null : (scope[0]?.tab?.name ?? null), dashboard.id);
  await finish(built, meta, fileName, signal);
  const { queries: cards, tabs: tabCount } = countScope(scope);
  return { fileName, pages: built.pages, cards, tabs: tabCount, lost: lostCards(tabs.flatMap((tab) => tab.cards)) };
}

/** One card as a PDF: the page's title is the card's, and the card takes the full width. */
export async function exportCardPdf(request: CardRequest): Promise<ExportOutcome> {
  const { widget, applied, signal } = request;
  const runs = await runCards(request.client, [widget], applied, signal, () => undefined);
  await document.fonts.ready;
  signal.throwIfAborted();
  const card: PdfCard = { widget, run: runs.get(widget.id) ?? null };
  const meta: PdfMeta = {
    title: widget.title,
    filters: appliedFilterPairs(request.filters, applied, joinList),
    exportedAt: new Date(),
    by: request.by,
  };
  const paint = { colors: readPdfColors() };
  const built = buildCardDocument(card, meta, paint, readLightLook().theme);
  const fileName = cardPdfName(widget.title, widget.id);
  await finish(built, meta, fileName, signal);
  return { fileName, pages: built.pages, cards: 1, tabs: 1, lost: lostCards([card]) };
}
