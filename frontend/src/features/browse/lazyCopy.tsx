// The copy dialogs load when one is opened.

import { lazy, Suspense, type ReactNode } from 'react';

import { ChunkFailed } from '../../components/ChunkFailed';
import { ErrorBoundary } from '../dashboards/ErrorBoundary';
import type { CopyDashboardProps, CopyQuestionProps } from './CopyDialog';

const CopyDashboardDialog = lazy(() => import('./CopyDialog').then((module) => ({ default: module.CopyDashboardDialog })));
const CopyQuestionDialog = lazy(() => import('./CopyDialog').then((module) => ({ default: module.CopyQuestionDialog })));

function Chunk({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <ErrorBoundary fallback={() => <ChunkFailed message="create.load_failed" onClose={onClose} />}>
      <Suspense fallback={null}>{children}</Suspense>
    </ErrorBoundary>
  );
}

export function LazyCopyDashboard(props: CopyDashboardProps) {
  return (
    <Chunk onClose={props.onClose}>
      <CopyDashboardDialog {...props} />
    </Chunk>
  );
}

export function LazyCopyQuestion(props: CopyQuestionProps) {
  return (
    <Chunk onClose={props.onClose}>
      <CopyQuestionDialog {...props} />
    </Chunk>
  );
}
