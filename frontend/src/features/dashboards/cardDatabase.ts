import type { Widget, WorkspaceDatabase } from '../../api/types';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';

/** The databases the cards of a board read, one for each. */
export function databasesRead(widgets: readonly Pick<Widget, 'project_id'>[]): number[] {
  return [...new Set(widgets.flatMap((widget) => widget.project_id ?? []))];
}

/**
 * The name of a card's database when its board reads from more than one, else
 * null: on a board of one database the tag would say the same on every card.
 * Also null while the name is unknown, so nothing flashes a wrong one.
 */
export function mixedDatabaseName(
  databaseId: number | null,
  onBoard: readonly number[],
  databases: readonly Pick<WorkspaceDatabase, 'id' | 'name'>[],
): string | null {
  if (databaseId === null || onBoard.length < 2) {
    return null;
  }
  return databases.find((database) => database.id === databaseId)?.name ?? null;
}

/**
 * Names each card's database for the board, from the tree the sidebar already
 * loaded. An admin's tree holds every database, so every name is found there.
 */
export function useDatabaseNames(widgets: readonly Pick<Widget, 'project_id'>[]): (databaseId: number | null) => string | null {
  const tree = useWorkspaceTree();
  const databases = tree.data?.databases ?? [];
  const onBoard = databasesRead(widgets);
  return (databaseId) => mixedDatabaseName(databaseId, onBoard, databases);
}
