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

/**
 * The databases a card can be put on. An admin's list holds every one; anyone else writes questions only, on the
 * MySQL and MariaDB databases they browse, which the tree lists.
 */
export function useCardDatabases(admin: boolean): CardDatabases {
  const projects = useProjects(admin);
  const tree = useWorkspaceTree();
  if (admin) {
    return { query: projects, databases: projects.data ?? null };
  }
  return { query: tree, databases: tree.data?.databases.filter((database) => database.kind === 'mysql') ?? null };
}

/**
 * What this person may write of a card, which decides the editor it opens in. Someone who is not an admin changes
 * a question only on a database they browse; of a SQL card, or any other question, the looks are theirs.
 * `databases` is the list above, and `widget` is null for a new card.
 */
export function cardAccess(admin: boolean, widget: Pick<QueryWidget, 'builder' | 'project_id'> | null, databases: readonly Pick<WorkspaceDatabase, 'id'>[]): CardAccess {
  if (admin) {
    return 'sql';
  }
  if (widget === null) {
    return 'question';
  }
  const browsed = databases.some((database) => database.id === widget.project_id);
  return browsed && widget.builder !== null && widget.builder !== undefined ? 'question' : 'looks';
}
