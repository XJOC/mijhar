import type { MarkKind } from './miniMarks';

// How far bars and rules stand from the cell's sides; a cell with padding of its own sets it to nothing.
const SIDES = 'absolute inset-0 flex flex-col justify-center px-(--mark-x,10%)';

/** The mark of a kind of card, as large as the cell that holds it: a picture of its shape, never of its numbers. */
export function Mark({ kind }: { kind: MarkKind }) {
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
    case 'columns':
      return (
        <span className="absolute inset-0 flex items-end gap-[4%] px-(--mark-x,10%) pt-(--mark-x,6%)">
          <span className="h-[34%] flex-1 rounded-t-hair bg-pale" />
          <span className="h-[52%] flex-1 rounded-t-hair bg-pale" />
          <span className="h-[44%] flex-1 rounded-t-hair bg-pale" />
          <span className="h-[62%] flex-1 rounded-t-hair bg-pale" />
          <span className="h-[88%] flex-1 rounded-t-hair bg-accent" />
          <span className="h-[70%] flex-1 rounded-t-hair bg-pale" />
          <span className="h-[56%] flex-1 rounded-t-hair bg-pale" />
        </span>
      );
    case 'bars':
      return (
        <span className={`${SIDES} gap-[9%]`}>
          <span className="h-[16%] w-[86%] rounded-hair bg-accent" />
          <span className="h-[16%] w-[58%] rounded-hair bg-pale" />
          <span className="h-[16%] w-[36%] rounded-hair bg-pale" />
        </span>
      );
    case 'ring':
      return <span className="absolute inset-0 m-auto aspect-square h-[62%] rounded-full border-4 border-pale border-t-accent" />;
    case 'rules':
      return (
        <span className={`${SIDES} gap-[18%]`}>
          <span className="h-px bg-seam-strong" />
          <span className="h-px bg-seam-strong" />
          <span className="h-px bg-seam-strong" />
        </span>
      );
  }
}
