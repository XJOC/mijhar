import { readInLight } from '../../dashboards/charts/theme';

/** The light theme's colors as the page's tokens give them (DESIGN.md, Colors). */
export interface PdfColors {
  panel: string;
  panel2: string;
  ink: string;
  ink2: string;
  muted: string;
  seam: string;
  seamStrong: string;
  up: string;
  down: string;
  warn: string;
  accent: string;
  prev: string;
  chart: readonly string[];
}

export function readPdfColors(): PdfColors {
  return readInLight((style) => {
    const read = (name: string) => style.getPropertyValue(name).trim();
    return {
      panel: read('--color-panel'),
      panel2: read('--color-panel-2'),
      ink: read('--color-ink'),
      ink2: read('--color-ink-2'),
      muted: read('--color-muted'),
      seam: read('--color-seam'),
      seamStrong: read('--color-seam-strong'),
      up: read('--color-up'),
      down: read('--color-down'),
      warn: read('--color-warn'),
      // Only charts draw with it: the first series colour of the identity.
      accent: read('--color-series-1'),
      prev: read('--color-prev'),
      chart: [1, 2, 3, 4, 5].map((slot) => read(`--color-series-${String(slot)}`)),
    };
  });
}
