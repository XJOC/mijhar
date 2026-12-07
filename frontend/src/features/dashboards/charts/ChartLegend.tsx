import { seriesColors, type Palette } from './palette';

interface ChartLegendProps {
  names: string[];
  palette: Palette;
}

/** Above the plot, in the page's own text (DESIGN.md, Line chart). One series needs none. */
export function ChartLegend({ names, palette }: ChartLegendProps) {
  if (names.length < 2) {
    return null;
  }
  const colors = seriesColors(palette, names.length);
  return (
    <ul className="flex flex-wrap gap-x-3.5 gap-y-1 text-label text-ink-2 max-phone:hidden">
      {names.map((name, index) => (
        <li key={name} className="flex items-center gap-1.5">
          <span aria-hidden="true" className="h-0.75 w-2.5 rounded-hair" style={{ backgroundColor: colors[index] }} />
          {name}
        </li>
      ))}
    </ul>
  );
}
