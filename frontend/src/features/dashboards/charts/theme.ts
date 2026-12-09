import { useTheme, type Theme } from '../../../components/theme';
import type { ChartTheme, Direction } from './chartConfig';

export interface ChartLook {
  /** The page theme the colors were read in; a new one means a new chart. */
  mode: Theme;
  theme: ChartTheme;
  dir: Direction;
}

const LABEL_SMALL_PX = 12;

// One reading per page theme, so a chart's configuration is rebuilt only when
// the theme changes, not on every render.
const looks = new Map<Theme, ChartLook>();

function readChartLook(mode: Theme, style: CSSStyleDeclaration): ChartLook {
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    mode,
    theme: {
      accent: read('--color-accent'),
      prev: read('--color-prev'),
      slots: [1, 2, 3, 4, 5].map((slot) => read(`--color-chart-${String(slot)}`)),
      panel: read('--color-panel'),
      text: read('--color-muted'),
      grid: read('--color-grid'),
      baseline: read('--color-seam-strong'),
      font: read('--font-ui'),
      // The label-small size; the canvas needs pixels, not the calc() of the token.
      fontSize: LABEL_SMALL_PX * (Number.parseFloat(read('--fs')) || 1),
    },
    dir: style.direction === 'rtl' ? 'rtl' : 'ltr',
  };
}

/**
 * Reads token values as the light theme gives them, whatever theme the page
 * is in: a PDF is printed, so it is always light (docs/design/share.md, "The
 * PDF page"). The probe sits in the document only while `read` runs.
 */
export function readInLight<T>(read: (style: CSSStyleDeclaration) => T): T {
  const probe = document.createElement('div');
  probe.dataset.theme = 'light';
  probe.hidden = true;
  document.body.append(probe);
  try {
    return read(getComputedStyle(probe));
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
  const cached = looks.get(mode);
  if (cached !== undefined) {
    return cached;
  }
  const look = readChartLook(mode, getComputedStyle(document.documentElement));
  looks.set(mode, look);
  return look;
}
