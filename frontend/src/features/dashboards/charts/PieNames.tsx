import { MarkButton, markRowClass } from '../MarkButton';
import { moveMarkFocus } from '../drill';
import type { Marks } from '../drillContext';
import type { PieNames as Place } from './chartConfig';

interface PieNamesProps {
  /** The slice names as the chart draws them, whole: a long one is cut by the layout and kept in the title. */
  names: readonly string[];
  /** One per name, as the ring draws them. */
  colors: readonly string[];
  /** One per name: its share of the total, already formatted. */
  shares: readonly string[];
  place: Exclude<Place, 'none'>;
  dir: 'rtl' | 'ltr';
  /** A slice and its name are one target: the name is a button when the slice filters. */
  marks: Marks;
  /** One per name: the slice's value as the card writes it. */
  figures: readonly (string | null)[];
}

// Beside the ring the names take a fixed share of the card, so the ring keeps the rest.
// Under it, or on a phone, they are capped in height and scroll, so the ring keeps its height.
const PLACE: Record<PieNamesProps['place'], string> = {
  side: 'flex order-first w-2/5 max-w-60 max-h-full max-phone:order-last max-phone:max-h-32 max-phone:w-full max-phone:max-w-none',
  below: 'flex max-h-32 w-full',
  phone: 'hidden max-h-32 w-full max-phone:flex',
};

/**
 * The slice names of a pie with each one's share of the total (DESIGN.md, Pie
 * ring). HTML, not canvas, so a name takes the page's font and a long one is cut
 * with an ellipsis by CSS; the tooltip shows it whole.
 */
export function PieNames({ names, colors, shares, place, dir, marks, figures }: PieNamesProps) {
  const spacing = names.length > 10 ? 'leading-5' : 'gap-1.5';
  const phone = names.length > 5 ? 'max-phone:grid! max-phone:auto-rows-max max-phone:grid-cols-2 max-phone:gap-x-4 max-phone:gap-y-0' : '';
  return (
    <ul
      dir={dir}
      tabIndex={!marks.active && names.length > 5 ? 0 : undefined}
      onKeyDown={(event) => moveMarkFocus(event, 'y')}
      className={`shrink-0 flex-col self-center overflow-y-auto text-label text-ink-2 ${spacing} ${phone} ${PLACE[place]}`}
      data-testid="pie-names"
    >
      {names.map((name, index) => (
        <li key={index} className={`flex min-h-6 min-w-0 shrink-0 items-center gap-1.5 max-phone:min-h-8 max-phone:py-0.5 ${name.length > 9 ? 'max-phone:col-span-2' : ''} ${markRowClass(marks, index)}`}>
          <MarkButton marks={marks} index={index} name={name} figure={figures[index] ?? null} />
          <span aria-hidden="true" className="size-2.5 shrink-0 rounded-hair" style={{ backgroundColor: colors[index] }} />
          <span className="min-w-0 flex-1 truncate max-phone:line-clamp-2 max-phone:whitespace-normal max-phone:wrap-anywhere" title={name}>
            {name}
          </span>
          <span dir="ltr" className="ps-2 font-mono text-muted">
            {shares[index]}
          </span>
        </li>
      ))}
    </ul>
  );
}
