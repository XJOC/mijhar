import { SkeletonBar } from '../../components/Skeleton';
import { t } from '../../i18n';
import { boardClass } from './grid';

// The names on the strip, the filters, and the cells of the first board: what a
// dashboard usually opens with, since its tabs are unknown until it arrives.
const TAB_NAMES = ['w-14', 'w-20', 'w-16', 'w-24'] as const;
const CELLS = ['col-span-2', 'col-span-1 max-phone:col-span-2', 'col-span-1 max-phone:col-span-2', 'col-span-3 max-phone:col-span-2', 'col-span-1 max-phone:col-span-2'] as const;

/**
 * The dashboard while it loads: the breadcrumb, title, filters and the tab
 * strip on its seam, then the board's cells (tabs.md, "Dashboard loading").
 * It sits in the content's own padding, so nothing moves when the data arrives.
 */
export function DashboardSkeleton() {
  return (
    <div
      role="status"
      aria-label={t('state.loading')}
      aria-busy="true"
      className="h-full overflow-auto px-6 pt-4.5 pb-6 max-phone:h-auto max-phone:overflow-visible max-phone:px-3.5 max-phone:pt-3.5"
    >
      <SkeletonBar className="w-40" />
      <SkeletonBar className="mt-4 h-6 w-1/3" />
      <SkeletonBar className="mt-2.5 w-1/2" />
      <div className="mt-4.5 flex gap-3">
        <SkeletonBar className="h-control w-44" />
        <SkeletonBar className="h-control w-44" />
      </div>
      <div className="mt-4 flex h-10 items-center gap-6 border-b border-seam">
        {TAB_NAMES.map((width) => (
          <SkeletonBar key={width} className={width} />
        ))}
      </div>
      <div className={`mt-3.5 ${boardClass('seamed')}`}>
        {CELLS.map((span, index) => (
          <div key={index} className={`flex flex-col gap-3 bg-panel px-3.5 pt-3 pb-3.5 ${span}`}>
            <SkeletonBar className="w-2/5" />
            <SkeletonBar className="h-full min-h-0 flex-1" />
          </div>
        ))}
      </div>
    </div>
  );
}
