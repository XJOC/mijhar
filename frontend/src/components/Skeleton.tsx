import { t } from '../i18n';

interface SkeletonProps {
  /** How many placeholder bars to show; roughly the number of lines the real content takes. */
  lines?: number;
}

export function Skeleton({ lines = 3 }: SkeletonProps) {
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true" className="flex flex-col gap-2">
      {Array.from({ length: lines }, (_, index) => (
        <div key={index} className="h-4 animate-pulse rounded bg-border" />
      ))}
    </div>
  );
}
