import { useSyncExternalStore } from 'react';

import { useTheme, type Theme } from '../../../components/theme';
import type { ChartTheme } from './chartConfig';

export interface ChartLook {
  /** Which reading of the tokens this is; a new one means a new chart, whose plugins keep their colors. */
  key: string;
  theme: ChartTheme;
}

const LABEL_SMALL_PX = 13;

// One reading per page theme, so a chart's configuration is rebuilt only when
// the theme or the identity changes, not on every render.
const looks = new Map<Theme, ChartLook>();
const readers = new Set<() => void>();
let reading = 0;

/** The organization's colours changed: every chart reads the tokens again. */
export function refreshChartLooks(): void {
  looks.clear();
  reading += 1;
  readers.forEach((reader) => reader());
}

function subscribe(reader: () => void): () => void {
  readers.add(reader);
  return () => {
    readers.delete(reader);
  };
}

function readChartLook(mode: Theme, style: CSSStyleDeclaration): ChartLook {
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    key: `${mode}-${String(reading)}`,
    theme: {
      // The series colours of the identity (tokens.css): a single series takes the first.
      accent: read('--color-series-1'),
      prev: read('--color-prev'),
      slots: [1, 2, 3, 4, 5].map((slot) => read(`--color-series-${String(slot)}`)),
      rest: [2, 3, 4, 5].map((slice) => read(`--color-slice-${String(slice)}`)),
      panel: read('--color-panel'),
      text: read('--color-muted'),
      ink: read('--color-ink'),
      onAccent: read('--color-on-accent'),
      pale: read('--color-pale'),
      grid: read('--color-grid'),
      baseline: read('--color-seam-strong'),
      font: read('--font-ui'),
      // The label-small size; the canvas needs pixels, not the calc() of the token.
      fontSize: LABEL_SMALL_PX * (Number.parseFloat(read('--fs')) || 1),
      dir: style.direction === 'rtl' ? 'rtl' : 'ltr',
    },
  };
}

/**
 * Reads token values as the light theme gives them, whatever theme the page
 * is in: a PDF is printed, so it is always light (docs/design/share.md, "The
 * PDF page"). The probe sits in the document only while `read` runs. A token
 * worked out from another stays a formula in `style`; `painted` gives the
 * colour the browser makes of it.
 */
export function readInLight<T>(read: (style: CSSStyleDeclaration, painted: (token: string) => string) => T): T {
  const probe = document.createElement('div');
  probe.dataset.theme = 'light';
  probe.hidden = true;
  document.body.append(probe);
  try {
    const style = getComputedStyle(probe);
    return read(style, (token) => {
      probe.style.color = `var(${token})`;
      return style.color;
    });
  } finally {
    probe.remove();
  }
}

/** The chart colors and the page direction in the light theme. */
export function readLightLook(): ChartLook {
  return readInLight((style) => readChartLook('light', style));
}

/** The chart colors from tokens.css and the page direction, as the canvas cannot use CSS itself. */
export function useChartLook(): ChartLook {
  const mode = useTheme();
  useSyncExternalStore(subscribe, () => reading, () => 0);
  const cached = looks.get(mode);
  if (cached !== undefined) {
    return cached;
  }
  const look = readChartLook(mode, getComputedStyle(document.documentElement));
  looks.set(mode, look);
  return look;
}
