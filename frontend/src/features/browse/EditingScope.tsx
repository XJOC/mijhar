import { useState, type ReactNode } from 'react';

import { useMe } from '../auth/useMe';
import { buildsSomewhere } from '../workspace/treeModel';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { CopyHost } from './CopyHost';
import { EditingContext, mayOpen, NOT_EDITING, type Editing } from './editing';
import { MoveHost } from './MoveHost';

/** Holds the one open inline change of a map page, who may make it, and the move dialog. */
export function EditingScope({ initial = NOT_EDITING, children }: { initial?: Editing; children: ReactNode }) {
  const [editing, edit] = useState<Editing>(initial);
  const admin = useMe().data?.role === 'admin';
  const projects = useWorkspaceTree().data?.projects ?? [];
  const builds = admin || buildsSomewhere(projects);
  return (
    <EditingContext value={{ editing: mayOpen(editing, admin, projects) ? editing : NOT_EDITING, edit, admin }}>
      {children}
      {builds && <MoveHost />}
      {builds && <CopyHost />}
    </EditingContext>
  );
}
