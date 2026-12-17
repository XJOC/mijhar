import { useCallback, useState } from 'react';

import type { WrittenRole } from '../../../api/types';
import { pathTo, type FolderIndex } from './folderIndex';
import { accessMap, accessOf, grantsOf, NO_GRANTS, sameGrants, type Access, type DatabaseLevel, type Grants } from './grants';
import type { TreeView } from './treeRows';
import type { RoleIndex } from './useRoleData';

export interface TreeDraft {
  grants: Grants;
  view: TreeView;
  open: ReadonlyMap<number, boolean>;
  touched: ReadonlySet<number>;
}

interface Saved {
  name: string;
  grants: Grants;
}

function savedFrom(role: WrittenRole | undefined): Saved {
  return role === undefined ? { name: '', grants: NO_GRANTS } : { name: role.name, grants: grantsOf(role) };
}

/** A role that grants folders opens on what it grants; one that grants none opens on all of them. */
function treeFrom(saved: Saved): TreeDraft {
  return { grants: saved.grants, view: saved.grants.folders.size > 0 ? 'granted' : 'all', open: new Map(), touched: new Set() };
}

function withLevel(index: FolderIndex, draft: TreeDraft, id: number, value: Access): TreeDraft {
  const folders = new Map(draft.grants.folders);
  const above = accessOf(accessMap(index, folders), id).above;
  // "يشاهد" under a view is what is already given, so choosing it removes the folder's own grant.
  if (value === 'no' || (value === 'view' && above === 'view')) {
    folders.delete(id);
  } else {
    folders.set(id, value);
  }
  // The path to the row stays as it is on screen, so a change never folds it away.
  const open = new Map(draft.open);
  pathTo(index, id)
    .slice(0, -1)
    .forEach((node) => open.set(node.id, true));
  return { ...draft, grants: { ...draft.grants, folders }, open, touched: new Set([...draft.touched, id]) };
}

export function withDatabase(draft: TreeDraft, id: number, level: DatabaseLevel, editable?: ReadonlySet<number>): TreeDraft {
  if (draft.grants.scopes?.has(id) || (editable && !editable.has(id))) return draft;
  const databases = new Set(draft.grants.databases);
  const builderOnly = new Set(draft.grants.builderOnly);
  if (level === 'no') databases.delete(id);
  else databases.add(id);
  if (level === 'builder') builderOnly.add(id);
  else builderOnly.delete(id);
  return { ...draft, grants: { ...draft.grants, databases, builderOnly } };
}

/** The role as typed and as saved. The name is held apart, so typing it redraws no folder. */
export function useRoleDraft(index: RoleIndex, role: WrittenRole | undefined) {
  const [saved, setSaved] = useState(() => savedFrom(role));
  const [name, setName] = useState(saved.name);
  const [tree, setTree] = useState(() => treeFrom(saved));

  const setLevel = useCallback((id: number, value: Access) => setTree((draft) => withLevel(index, draft, id, value)), [index]);
  const setOpen = useCallback((id: number, open: boolean) => setTree((draft) => ({ ...draft, open: new Map([...draft.open, [id, open]]) })), []);
  const setView = useCallback((view: TreeView) => setTree((draft) => ({ ...draft, view })), []);
  const setDatabase = useCallback(
    (id: number, level: DatabaseLevel) => setTree((draft) => withDatabase(draft, id, level, index.editableDatabases)),
    [index.editableDatabases],
  );

  /** The draft starts again from what was saved; what was typed while the save was on its way stays. */
  function markSaved(next: WrittenRole) {
    const to = savedFrom(next);
    setSaved(to);
    setName((typed) => (typed.trim() === to.name ? to.name : typed));
    setTree((draft) => (sameGrants(index, draft.grants, to.grants) ? treeFrom(to) : draft));
  }

  function discard() {
    setName(saved.name);
    setTree(treeFrom(saved));
  }

  return { saved, name, setName, tree, setLevel, setOpen, setView, setDatabase, markSaved, discard };
}
