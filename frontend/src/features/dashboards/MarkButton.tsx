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
  return `relative ${marks.dimming && !marks.lit(index) ? 'opacity-55' : ''}`;
}

/**
 * The whole row as one button laid over it, so a thin bar is as easy to hit as
 * its label. A mark that cannot filter has none: no pointer, no tab stop.
 */
export function MarkButton({ marks, index, name, figure }: MarkButtonProps) {
  if (marks.target(index) === null) {
    return null;
  }
  return (
    <button
      type="button"
      data-mark
      data-value={marks.target(index)?.value}
      title={marks.hint(index) ?? undefined}
      aria-label={marks.label(index, name, figure)}
      aria-haspopup={marks.menu(index) ? 'menu' : undefined}
      aria-current={marks.lit(index) ? 'true' : undefined}
      tabIndex={marks.tabIndex(index)}
      onFocus={() => marks.focused(index)}
      onClick={(event) => marks.pick(index, event.nativeEvent, event.currentTarget, figure)}
      className="absolute inset-0 z-1 cursor-pointer rounded-sm bg-transparent transition-colors duration-150 ease-standard hover:bg-panel-2/60"
    />
  );
}
