import { lazy, Suspense } from 'react';

import { Skeleton } from '../../components/Skeleton';
import type { LeaveKind } from './LeavePage';

// A recipient opens this once, from an email; it stays out of the first bundle.
const LeavePage = lazy(() => import('./LeavePage').then((module) => ({ default: module.LeavePage })));

function Leave({ kind }: { kind: LeaveKind }) {
  return (
    <Suspense fallback={<Skeleton lines={3} />}>
      <LeavePage kind={kind} />
    </Suspense>
  );
}

export const LazyAlertLeavePage = () => <Leave kind="alerts" />;
export const LazyReportLeavePage = () => <Leave kind="schedules" />;
