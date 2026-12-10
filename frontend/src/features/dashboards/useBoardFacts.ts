import { useCallback } from 'react';

import type { Widget } from '../../api/types';
import { usesDatabase } from '../questions/access';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { useDatabaseNames } from './cardDatabase';
import { isTextCard } from './cardKind';

/**
 * Which cards offer "save as question": a query of the card's own, on a database the person uses, on a board they
 * may change, with no alert holding the card. The tree is the sidebar's, so opening a board asks for nothing more.
 */
function useSavableCards(editable: boolean, admin: boolean): (widget: Widget) => boolean {
  const databases = useWorkspaceTree().data?.databases;
  return useCallback(
    (widget: Widget) =>
      editable &&
      !isTextCard(widget) &&
      (widget.question ?? null) === null &&
      widget.locked !== true &&
      widget.project_id !== null &&
      usesDatabase(admin, databases ?? [], widget.project_id),
    [editable, admin, databases],
  );
}

/** What the board asks of the app about its cards: another database's name, and which may be saved as a question. */
export function useBoardFacts(widgets: readonly Widget[], editable: boolean, admin: boolean) {
  return { databaseName: useDatabaseNames(widgets), savable: useSavableCards(editable, admin) };
}
