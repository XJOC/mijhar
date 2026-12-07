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

function readChartLook(mode: Theme): ChartLook {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    mode,
    theme: {
      accent: read('--color-accent'),
      prev: read('--color-prev'),
      panel: read('--color-panel'),
      text: read('--color-muted'),
      ink: read('--color-ink'),
      grid: read('--color-grid'),
      baseline: read('--color-seam-strong'),
      tooltip: read('--color-panel-2'),
      font: read('--font-ui'),
      mono: read('--font-mono'),
      // The label-small size; the canvas needs pixels, not the calc() of the token.
      fontSize: LABEL_SMALL_PX * (Number.parseFloat(read('--fs')) || 1),
    },
    dir: style.direction === 'rtl' ? 'rtl' : 'ltr',
  };
}

/** The chart colors from tokens.css and the page direction, as the canvas cannot use CSS itself. */
export function useChartLook(): ChartLook {
  const mode = useTheme();
  const cached = looks.get(mode);
  if (cached !== undefined) {
    return cached;
  }
  const look = readChartLook(mode);
  looks.set(mode, look);
  return look;
}
