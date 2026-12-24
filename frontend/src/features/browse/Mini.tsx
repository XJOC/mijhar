import type { OutlineCard } from '../../api/navigation';
import type { Layout } from '../../api/types';
import { Icon } from '../../components/icons';
import { columnSpan, rowSpan } from '../dashboards/grid';
import { cardsInView, markOf, type MarkKind } from './miniMarks';

// The board's own placement (grid.ts) on 24 columns and three rows. What a card has
// below the third row lands in an implicit row of no height, which the frame clips.
const FRAME = 'grid aspect-[5/2] grid-cols-24 grid-rows-3 auto-rows-[0px] overflow-hidden rounded-sm';
// The organization's shape, as its boards have it: one sheet with hairlines, or cards on the frame's ground.
const SEAMED = `${FRAME} gap-px border border-seam-strong bg-seam-strong`;
// 24 columns have 23 gaps, so the phone's 96px frame takes them at half the size.
const SPACED = `${FRAME} gap-1 bg-bg p-1.5 max-phone:gap-0.5 max-phone:p-1`;
/** A picture with nothing of its own to draw: an empty board, or a table. It holds a mark in its middle. */
export const PLAIN_PICTURE = 'grid aspect-[5/2] place-items-center rounded-sm bg-bg text-muted';

const CELL = 'relative min-h-0 min-w-0 overflow-hidden';

function Mark({ kind }: { kind: MarkKind }) {
  switch (kind) {
    case 'figure':
      return (
        <>
          <span className="absolute start-[12%] top-[30%] h-[24%] w-[46%] rounded-hair bg-current" />
          <span className="absolute start-[12%] top-[66%] h-0.5 w-[28%] bg-current opacity-50" />
        </>
      );
    case 'line':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
          <path d="M0,78 20,60 40,66 60,40 80,46 100,24V100H0Z" className="fill-accent/16" />
          <polyline points="0,78 20,60 40,66 60,40 80,46 100,24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="text-accent" />
        </svg>
      );
    case 'bars':
      return (
        <span className="absolute inset-0 flex flex-col justify-center gap-[9%] px-[10%]">
          <span className="h-[16%] w-[86%] rounded-hair bg-accent" />
          <span className="h-[16%] w-[58%] rounded-hair bg-pale" />
          <span className="h-[16%] w-[36%] rounded-hair bg-pale" />
        </span>
      );
    case 'ring':
      return <span className="absolute inset-0 m-auto aspect-square h-[62%] rounded-full border-4 border-pale border-t-accent" />;
    case 'rules':
      return (
        <span className="absolute inset-0 flex flex-col justify-center gap-[18%] px-[10%]">
          <span className="h-px bg-seam-strong" />
          <span className="h-px bg-seam-strong" />
          <span className="h-px bg-seam-strong" />
        </span>
      );
  }
}

/** The first figure stands on the brand's colour, as it does on the board (`leadCard`). */
function leads(outline: readonly OutlineCard[], index: number): boolean {
  const first = outline.findIndex(([, , type]) => type !== 'text' && type !== 'heading');
  return index === first && outline[index]?.[2] === 'kpi';
}

/**
 * A dashboard's board in miniature, drawn from its outline alone, so a map page
 * runs no query. Cards take the columns and rows the board gives them, and
 * three rows show. The frame follows the organization's card shape.
 */
export function Mini({ outline, layout, className = '' }: { outline: readonly OutlineCard[]; layout: Layout; className?: string }) {
  if (outline.length === 0) {
    return (
      <span aria-hidden="true" className={`${PLAIN_PICTURE} ${className}`}>
        <Icon name="grid" size={22} />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={`${layout === 'spaced' ? SPACED : SEAMED} ${className}`}>
      {cardsInView(outline).map(([width, height, type], index) => (
        <i key={index} className={`${CELL} ${columnSpan(width)} ${rowSpan(height)} ${layout === 'spaced' ? 'rounded-xs' : ''} ${leads(outline, index) ? 'bg-field text-on-field' : 'bg-panel text-seam-strong'}`}>
          <Mark kind={markOf(type)} />
        </i>
      ))}
    </span>
  );
}
