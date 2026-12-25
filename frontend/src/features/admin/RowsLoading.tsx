import { SkeletonBar } from '../../components/Skeleton';
import { t } from '../../i18n';

/** A list on its white card, in the shape of its rows, while it is read. */
export function RowsLoading({ label = t('state.loading') }: { label?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="overflow-hidden rounded-sheet bg-panel">
      {['w-2/5', 'w-3/5', 'w-1/2', 'w-4/6', 'w-1/2', 'w-3/6'].map((width, row) => (
        <div key={row} className="border-b border-grid px-5 py-4 last:border-b-0 max-phone:px-4">
          <SkeletonBar className={width} />
        </div>
      ))}
    </div>
  );
}
