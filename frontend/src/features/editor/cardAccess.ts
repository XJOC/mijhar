import type { UseQueryResult } from '@tanstack/react-query';

import type { WorkspaceDatabase } from '../../api/types';
import { useProjects } from '../admin/adminQueries';
import type { QueryWidget } from '../dashboards/cardKind';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import type { CardAccess } from './useBuilderCard';

interface CardDatabases {
  /** The request behind the list, for its loading and error states. */
  query: UseQueryResult<unknown>;
  /** Null until the list arrives. */
  databases: readonly WorkspaceDatabase[] | null;
}

/** The databases a card can be put on: every one for the admin, else those the person uses, which the tree lists. */
export function useCardDatabases(admin: boolean): CardDatabases {
  const projects = useProjects(admin);
  const tree = useWorkspaceTree();
  if (admin) {
    return { query: projects, databases: projects.data ?? null };
  }
  return { query: tree, databases: tree.data?.databases ?? null };
}

/**
 * What this person may write of a card, which is a question about the database it reads: of one they use, its query,
 * of any other only its looks. `databases` is the list above, and `widget` is null for a new card.
 */
export function cardAccess(admin: boolean, widget: Pick<QueryWidget, 'project_id'> | null, databases: readonly Pick<WorkspaceDatabase, 'id'>[]): CardAccess {
  if (admin) {
    return 'admin';
  }
  return widget === null || databases.some((database) => database.id === widget.project_id) ? 'uses' : 'looks';
}
