import type { ChartTheme, Direction } from './chartConfig';

const SERIES_TOKENS = [
  '--color-chart-1',
  '--color-chart-2',
  '--color-chart-3',
  '--color-chart-4',
  '--color-chart-5',
  '--color-chart-6',
];

/** The chart colors from tokens.css and the page direction, as the canvas cannot use CSS itself. */
export function readChartTheme(): { theme: ChartTheme; dir: Direction } {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    theme: {
      series: SERIES_TOKENS.map(read),
      text: read('--color-chart-text'),
      grid: read('--color-chart-grid'),
      surface: read('--color-chart-surface'),
      font: read('--font-sans'),
    },
    dir: style.direction === 'rtl' ? 'rtl' : 'ltr',
  };
}
