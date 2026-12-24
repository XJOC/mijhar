import type { Marks } from './drillContext';

interface MarkButtonProps {
  marks: Marks;
  index: number;
  /** The mark's name as the card writes it. */
  name: string;
  /** The card's figure for it, for the sentence screen readers get. */
  figure: string | null;
}

/** A row that dims beside the lit one; the row holding the button is its positioning box. */
export function markRowClass(marks: Marks, index: number): string {
  if (!marks.active || marks.target(index) === null) {
    return '';
  }
  // Reserve space on the row itself, including compact legends. The waterfall grid uses 22px tracks.
  return `relative min-h-11! min-w-11! [ol.grid>&]:row-span-2 ${marks.dimming && !marks.lit(index) ? 'opacity-55' : ''}`;
}

/**
 * The whole row as one button laid over it, so a thin bar is as easy to hit as
 * its label. A mark without actions has no pointer or tab stop.
 */
export function MarkButton({ marks, index, name, figure }: MarkButtonProps) {
  const target = marks.target(index);
  if (target === null) {
    return null;
  }
  const hint = marks.hint(index) ?? undefined;
  const label = marks.label(index, name, figure);
  return (
    <button
      type="button"
      data-mark
      data-column={target.link?.column}
      data-value={target.value}
      title={target.link && hint ? `${label} · ${hint}` : hint}
      aria-label={label}
      aria-description={target.link ? hint : undefined}
      aria-haspopup={marks.menu(index) ? 'menu' : undefined}
      aria-current={marks.lit(index) ? 'true' : undefined}
      tabIndex={marks.tabIndex(index)}
      onFocus={() => marks.focused(index)}
      onClick={(event) => marks.pick(index, event.nativeEvent, event.currentTarget, figure)}
      className="absolute inset-0 z-1 min-h-11 min-w-11 cursor-pointer rounded-sm bg-transparent transition-colors duration-150 ease-standard hover:bg-panel-2/60 focus-visible:-outline-offset-2"
    />
  );
}
