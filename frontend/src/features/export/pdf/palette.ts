import { readInLight } from '../../dashboards/charts/theme';

/** The light theme's colors as the page's tokens give them (DESIGN.md, Colors). */
export interface PdfColors {
  /** The ground spaced cards stand on. */
  bg: string;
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
  /** The marks beside the one that leads. */
  pale: string;
  grid: string;
  /** The brand's field the first number of a board stands on, its words, and the body of its trend. */
  field: string;
  onField: string;
  fieldMass: string;
  chart: readonly string[];
}

export function readPdfColors(): PdfColors {
  return readInLight((style, painted) => {
    const read = (name: string) => style.getPropertyValue(name).trim();
    return {
      bg: read('--color-bg'),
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
      pale: read('--color-pale'),
      grid: read('--color-grid'),
      field: read('--color-field'),
      onField: read('--color-on-field'),
      // The renderer cannot work a formula out.
      fieldMass: painted('--color-field-mass'),
      chart: [1, 2, 3, 4, 5].map((slot) => read(`--color-series-${String(slot)}`)),
    };
  });
}

/** What a card on the brand's field draws with, as the page's `on-field` reassigns its tokens. */
export function onFieldColors(colors: PdfColors): PdfColors {
  const { field, onField, fieldMass } = colors;
  return { ...colors, panel: field, panel2: fieldMass, pale: fieldMass, grid: fieldMass, ink: onField, ink2: onField, muted: onField, accent: onField, up: onField, down: onField, prev: onField };
}
