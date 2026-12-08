import type { ReactNode } from 'react';

import type { ChartType } from '../../../api/types';
import { SkeletonBar } from '../../../components/Skeleton';
import { t } from '../../../i18n';

// Each placeholder row's bar width, as a percent of its track.
const BAR_ROWS = [76, 58, 34, 30, 26];
const FUNNEL_STEPS = [100, 62, 17, 7, 4];

function Gauge() {
  return (
    <svg width="160" height="96" viewBox="0 0 160 96" aria-hidden="true" className="mx-auto mt-2">
      <path d="M12,84A68,68 0 0 1 148,84" fill="none" strokeWidth="12" className="animate-pulse stroke-skel" />
    </svg>
  );
}

function shape(kind: ChartType): ReactNode {
  switch (kind) {
    case 'kpi':
    case 'progress':
      return (
        <>
          <SkeletonBar className="mt-1 h-6 w-4/5" />
          <SkeletonBar className="mt-2.5 w-2/3" />
          {kind === 'progress' && <SkeletonBar className="mt-3.5 h-3" />}
        </>
      );
    case 'gauge':
      return <Gauge />;
    case 'hbar':
      return BAR_ROWS.map((width) => (
        <span key={width} className="mt-3 grid grid-cols-[56px_1fr] items-center gap-2.5">
          <SkeletonBar className="w-14" />
          <span className="block h-4 animate-pulse rounded-e-[3px] bg-skel" style={{ width: `${String(width)}%` }} />
        </span>
      ));
    case 'funnel':
      return FUNNEL_STEPS.map((width) => (
        <span key={width} className="mt-3.5 block">
          <SkeletonBar className="w-2/5" />
          <span className="mt-1.5 block h-2.5 animate-pulse rounded-e-[3px] bg-skel" style={{ width: `${String(Math.max(width, 4))}%` }} />
        </span>
      ));
    default:
      return (
        <>
          <SkeletonBar className="w-2/5" />
          <SkeletonBar className="mt-4 h-42.5" />
        </>
      );
  }
}

/**
 * Placeholder bars in the shape of the new card types, shown while the code
 * that draws one loads: a figure and a line, a pulsing arc, label and bar
 * rows, name and track pairs, or a block (charts.md, "Four states").
 */
export function ChartSkeleton({ kind }: { kind: ChartType }) {
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true" className="flex flex-col">
      {shape(kind)}
    </div>
  );
}
