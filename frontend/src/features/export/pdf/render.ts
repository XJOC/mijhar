import { PdfRenderer } from 'takumi-pdf';

import { language } from '../../../i18n';
import { FONT_STACK, loadFonts } from './fonts';
import { MARGIN } from './geometry';
import type { Html } from './html';

// One renderer for the page's life: it keeps the registered fonts, so the
// second export does not load them again.
let renderer: PdfRenderer | null = null;

export interface RenderRequest {
  html: Html;
  /** The footer band, drawn at the foot of every page. */
  footer: string;
  title: string;
  author: string;
  signal: AbortSignal;
}

/** The document as a PDF: A4 landscape, the margins of geometry.ts, text kept as text. */
export async function renderPdf(request: RenderRequest): Promise<Uint8Array<ArrayBuffer>> {
  renderer ??= new PdfRenderer();
  const fonts = await loadFonts(request.signal);
  request.signal.throwIfAborted();
  return renderer.render(request.html, {
    size: 'a4',
    landscape: true,
    margin: { top: MARGIN.top, right: MARGIN.right, bottom: MARGIN.bottom, left: MARGIN.left },
    footer: request.footer,
    fonts: fonts.map((font) => ({ name: font.name, data: font.data, weight: font.weight })),
    fontFamilies: FONT_STACK,
    lang: language.code,
    metadata: { title: request.title, authors: [request.author], creator: 'Mijhar' },
    // One character no font covers must not fail the whole file.
    uncoveredText: 'blank',
    signal: request.signal,
  });
}
