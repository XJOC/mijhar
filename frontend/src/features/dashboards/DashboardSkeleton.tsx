import { SkeletonBar } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useShell } from '../workspace/shell';
import { boardClass, cellFrame, cellRoom, pageBox } from './grid';
import { useBoardLayout } from './useBoardLayout';

// The names on the strip, the filters, and the cells of the first board: what a
// dashboard usually opens with, since its tabs are unknown until it arrives.
const TAB_NAMES = ['w-14', 'w-20', 'w-16', 'w-24'] as const;
const CELLS = ['col-span-2', 'col-span-1 max-phone:col-span-2', 'col-span-1 max-phone:col-span-2', 'col-span-3 max-phone:col-span-2', 'col-span-1 max-phone:col-span-2'] as const;

/**
 * The dashboard while it loads: the breadcrumb where the sidebar does not say it, the title, filters and the tab
 * strip on its seam, then the board's cells in the organization's shape (tabs.md, "Dashboard loading").
 * It is the content's own box, so nothing moves when the data arrives.
 */
export function DashboardSkeleton() {
  const layout = useBoardLayout();
  const { columnShown } = useShell();
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true" className={pageBox(layout)}>
      <SkeletonBar className={`mb-3 w-40 max-phone:my-5 ${columnShown ? 'hidden max-phone:block' : ''}`} />
      <div className="flex min-h-10 items-center">
        <SkeletonBar className="h-8 w-1/3" />
      </div>
      <SkeletonBar className="mt-3 h-12 phone:hidden" />
      <div className="mt-3 mb-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
        <div className="flex gap-2 max-phone:w-full max-phone:*:flex-1">
          <SkeletonBar className="h-field w-36" />
          <SkeletonBar className="h-field w-36" />
        </div>
        <div className="flex h-10 items-center gap-6 border-b border-seam">
          {TAB_NAMES.map((width) => (
            <SkeletonBar key={width} className={width} />
          ))}
        </div>
      </div>
      <div className={boardClass(layout)}>
        {CELLS.map((span, index) => (
          <div key={index} className={`flex flex-col gap-3 bg-panel ${cellRoom(layout)} ${cellFrame(layout)} ${span}`}>
            <SkeletonBar className="w-2/5" />
            <SkeletonBar className="h-full min-h-0 flex-1" />
          </div>
        ))}
      </div>
    </div>
  );
}
