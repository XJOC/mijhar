import type { UseQueryResult } from '@tanstack/react-query';

import type { WorkspaceDatabase } from '../../api/types';
import { useProjects } from '../admin/adminQueries';
import type { QueryWidget } from '../dashboards/cardKind';
import { authorable } from '../questions/access';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import type { CardAccess } from './useBuilderCard';

interface CardDatabases {
  /** The request behind the list, for its loading and error states. */
  query: UseQueryResult<unknown>;
  /** Null until the list arrives. */
  databases: readonly WorkspaceDatabase[] | null;
}

export function cardDatabases(databases: readonly WorkspaceDatabase[]): WorkspaceDatabase[] {
  return databases.filter((db) => authorable(db) && (!db.builder_only || db.kind === 'mysql'));
}

export function useCardDatabases(admin: boolean): CardDatabases {
  const projects = useProjects(admin);
  const tree = useWorkspaceTree();
  if (admin) {
    return { query: projects, databases: projects.data ?? null };
  }
  return { query: tree, databases: tree.isSuccess ? cardDatabases(tree.data.databases) : null };
}

/**
 * What this person may write of a card, which is a question about the database it reads: a matching grant edits
 * the query, otherwise only its looks. `databases` is the list above, and `widget` is null for a new card.
 */
export function cardAccess(admin: boolean, widget: Pick<QueryWidget, 'project_id' | 'builder'> | null, databases: readonly Pick<WorkspaceDatabase, 'id' | 'builder_only' | 'field_scope'>[]): CardAccess {
  if (admin) {
    return 'admin';
  }
  if (widget === null) return 'uses';
  const db = databases.find((item) => item.id === widget.project_id);
  // The server withholds the definition when an existing query needs SQL access.
  if (!db || !authorable(db) || (db.builder_only && !widget.builder)) return 'looks';
  return 'uses';
}
