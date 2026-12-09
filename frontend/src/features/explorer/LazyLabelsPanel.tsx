import { lazy, Suspense } from 'react';

import type { SchemaTable } from '../../api/types';
import { Skeleton } from '../../components/Skeleton';

// Only an admin who opens the form downloads it.
const LabelsPanel = lazy(() => import('./LabelsPanel').then((module) => ({ default: module.LabelsPanel })));

export const LABELS_PANEL_ID = 'explorer-labels-panel';

export function LazyLabelsPanel(props: { projectId: number; table: SchemaTable; onClose: () => void }) {
  return (
    <div id={LABELS_PANEL_ID} className="flex shrink-0 flex-col">
      <Suspense fallback={<Skeleton lines={4} />}>
        <LabelsPanel {...props} />
      </Suspense>
    </div>
  );
}
