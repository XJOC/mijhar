import { useState, type ReactNode } from 'react';

import { useMe } from '../auth/useMe';
import { EditingContext, NOT_EDITING, type Editing } from './editing';
import { MoveHost } from './MoveHost';

/** Holds the one open inline change of a map page, who may make it, and the move dialog. */
export function EditingScope({ initial = NOT_EDITING, children }: { initial?: Editing; children: ReactNode }) {
  const [editing, edit] = useState<Editing>(initial);
  const canEdit = useMe().data?.role === 'admin';
  return (
    <EditingContext value={{ editing: canEdit ? editing : NOT_EDITING, edit, canEdit }}>
      {children}
      {canEdit && <MoveHost />}
    </EditingContext>
  );
}
