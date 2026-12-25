interface ChartLegendProps {
  names: string[];
  /** One per name, as the plot draws them. */
  colors: readonly string[];
  /** Bars: square swatches, and kept on phones, where no axis mark names the series. */
  squares?: boolean;
}

/** Above the plot, in the page's own text (DESIGN.md, Line chart). One series needs none. */
export function ChartLegend({ names, colors, squares = false }: ChartLegendProps) {
  if (names.length < 2) {
    return null;
  }
  return (
    <ul className={`flex flex-wrap gap-x-3.5 gap-y-1 text-label text-ink-2 in-[.answer-stage]:text-[length:clamp(var(--text-label),1.6cqi,18px)] ${squares ? '' : 'max-phone:hidden'}`}>
      {names.map((name, index) => (
        <li key={`${String(index)}-${name}`} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={`rounded-hair ${squares ? 'size-2' : 'h-0.75 w-2.5'}`} style={{ backgroundColor: colors[index] }} />
          {name}
        </li>
      ))}
    </ul>
  );
}
