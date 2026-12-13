import type { OutlineCard } from '../../api/navigation';
import type { Layout } from '../../api/types';
import { columnSpan, rowSpan } from '../dashboards/grid';
import { markOf, type MarkKind } from './miniMarks';

// The board's own placement (grid.ts) on 24 columns and three rows. A card that
// starts below the third row lands in an implicit row of no height, which the frame clips.
const FRAME = 'grid aspect-[5/2] grid-cols-24 grid-rows-3 auto-rows-[0px] overflow-hidden';
const SEAMED = `${FRAME} gap-px rounded-sm border border-seam-strong bg-seam-strong`;
const SPACED = `${FRAME} gap-0.75`;
const EMPTY = 'aspect-[5/2] rounded-sm border border-seam bg-bg';

const CELL = 'relative min-h-0 min-w-0 bg-bg';

function Mark({ kind }: { kind: MarkKind }) {
  switch (kind) {
    case 'figure':
      return (
        <>
          <span className="absolute start-[14%] top-[28%] h-[3px] w-[46%] bg-accent" />
          <span className="absolute start-[14%] top-[60%] h-0.5 w-[26%] bg-seam-strong" />
        </>
      );
    case 'line':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute start-[8%] top-[22%] h-[62%] w-[84%] overflow-visible">
          <polyline points="0,70 20,52 40,60 60,30 80,38 100,14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="text-accent-text" />
        </svg>
      );
    case 'bars':
      return (
        <span className="absolute inset-y-0 flex w-[76%] flex-col justify-center gap-[14%] ps-[12%]">
          <span className="h-[3px] w-[82%] bg-accent" />
          <span className="h-[3px] w-[58%] bg-muted" />
          <span className="h-[3px] w-[36%] bg-muted" />
        </span>
      );
    case 'ring':
      return <span className="absolute inset-0 m-auto aspect-square h-[56%] rounded-full border-2 border-accent" />;
    case 'rules':
      return (
        <span className="absolute inset-y-0 flex w-[80%] flex-col justify-center gap-[20%] ps-[10%]">
          <span className="h-px bg-muted" />
          <span className="h-px bg-muted" />
          <span className="h-px bg-muted" />
        </span>
      );
  }
}

/**
 * A dashboard's board in miniature, drawn from its outline alone, so a map page
 * runs no query. Cards take the columns and rows the board gives them, and
 * three rows show. The frame follows the organization's card shape.
 */
export function Mini({ outline, layout, className = '' }: { outline: readonly OutlineCard[]; layout: Layout; className?: string }) {
  if (outline.length === 0) {
    return <span aria-hidden="true" className={`block ${EMPTY} ${className}`} />;
  }
  return (
    <span aria-hidden="true" className={`${layout === 'spaced' ? SPACED : SEAMED} ${className}`}>
      {outline.map(([width, height, type], index) => (
        <i key={index} className={`${CELL} ${columnSpan(width)} ${rowSpan(height)} ${layout === 'spaced' ? 'rounded-hair border border-seam-strong' : ''}`}>
          <Mark kind={markOf(type)} />
        </i>
      ))}
    </span>
  );
}
