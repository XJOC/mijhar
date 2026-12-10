import { lazy, Suspense, useEffect } from 'react';

import type { SchemaTable } from '../../api/types';
import { Icon } from '../../components/icons';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import type { LabelsEditing } from './useLabelsEditing';

// Only an admin who opens the form downloads it.
const LabelsPanel = lazy(() => import('./LabelsPanel').then((module) => ({ default: module.LabelsPanel })));

export const LABELS_PANEL_ID = 'explorer-labels-panel';
const RECEIPT_MS = 4000;

/** Says the names were saved, then leaves by itself; the panel it replaces has just closed. */
function SavedReceipt({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDone, RECEIPT_MS);
    return () => clearTimeout(timer);
  }, [onDone]);
  return (
    <p role="status" className="flex items-center gap-2 text-label text-ink-2">
      <Icon name="check" size={16} className="text-up" />
      {t('explorer.names_saved')}
    </p>
  );
}

interface SlotProps {
  projectId: number;
  table: SchemaTable;
  names: LabelsEditing;
}

/** The names form while it is open, and the line that confirms a save. */
export function LabelsSlot({ projectId, table, names }: SlotProps) {
  return (
    <>
      {names.editing && (
        <div id={LABELS_PANEL_ID} className="flex shrink-0 flex-col">
          <Suspense fallback={<Skeleton lines={4} />}>
            <LabelsPanel projectId={projectId} table={table} onClose={names.close} onSaved={names.finishSave} />
          </Suspense>
        </div>
      )}
      {names.saved && <SavedReceipt onDone={names.dismissSaved} />}
    </>
  );
}
