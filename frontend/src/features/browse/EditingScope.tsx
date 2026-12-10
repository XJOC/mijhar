import { useState, type ReactNode } from 'react';

import { useMe } from '../auth/useMe';
import { buildsSomewhere } from '../workspace/treeModel';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { EditingContext, NOT_EDITING, type Editing } from './editing';
import { MoveHost } from './MoveHost';

/** The changes to folders and projects, which are the admin's alone. */
const FOLDER_CHANGES: readonly Editing['kind'][] = ['new-folder', 'rename-folder', 'confirm-folder', 'move-folder'];

/** Holds the one open inline change of a map page, who may make it, and the move dialog. */
export function EditingScope({ initial = NOT_EDITING, children }: { initial?: Editing; children: ReactNode }) {
  const [editing, edit] = useState<Editing>(initial);
  const admin = useMe().data?.role === 'admin';
  const tree = useWorkspaceTree();
  // Someone who builds nowhere opens no change, whatever the address they came from asked.
  const builds = admin || buildsSomewhere(tree.data?.projects ?? []);
  const allowed = admin || (builds && !FOLDER_CHANGES.includes(editing.kind));
  return (
    <EditingContext value={{ editing: allowed ? editing : NOT_EDITING, edit, admin }}>
      {children}
      {builds && <MoveHost />}
    </EditingContext>
  );
}
