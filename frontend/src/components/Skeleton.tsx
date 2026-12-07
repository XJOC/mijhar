import { t } from '../i18n';

interface SkeletonProps {
  /** How many placeholder bars to show; roughly the number of lines the real content takes. */
  lines?: number;
}

/** One pulsing 12px bar; `className` sets its width and height to follow the content's shape. */
export function SkeletonBar({ className = '' }: { className?: string }) {
  return <span className={`block h-3 animate-pulse rounded-sm bg-skel ${className}`} />;
}

const WIDTHS = ['w-1/2', 'w-4/5', 'w-2/3', 'w-3/4', 'w-3/5'] as const;

export function Skeleton({ lines = 3 }: SkeletonProps) {
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true" className="flex flex-col gap-2.5">
      {Array.from({ length: lines }, (_, index) => (
        <SkeletonBar key={index} className={WIDTHS[index % WIDTHS.length]} />
      ))}
    </div>
  );
}
