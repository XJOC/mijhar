import { useTheme, type Theme } from '../../../components/theme';
import type { ChartTheme, Direction } from './chartConfig';

interface ChartLook {
  theme: ChartTheme;
  dir: Direction;
}

// One reading per page theme, so a chart's configuration is rebuilt only when
// the theme changes, not on every render.
const looks = new Map<Theme, ChartLook>();

function readChartLook(): ChartLook {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    theme: {
      accent: read('--color-accent'),
      prev: read('--color-prev'),
      panel: read('--color-panel'),
      text: read('--color-muted'),
      grid: read('--color-grid'),
      font: read('--font-ui'),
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
  const look = readChartLook();
  looks.set(mode, look);
  return look;
}
