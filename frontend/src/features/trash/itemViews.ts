import type { QueryKey } from '@tanstack/react-query';

import { ALERTS_KEY } from '../../api/alerts';
import { PUBLIC_LINKS_KEY } from '../../api/publicLinks';
import { questionKeys } from '../../api/questions';
import { REPORTS_KEY } from '../../api/reports';
import { TRASH_KEY } from '../../api/trash';
import { RECENT_KEY } from '../browse/useFavorite';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';

/**
 * Every list that shows a dashboard or a question, or what hangs from one: stale after a move to
 * the trash, a restore and a permanent delete. The search index is marked by `useAdminMutation`.
 */
export const ITEM_VIEWS: readonly QueryKey[] = [
  TRASH_KEY,
  WORKSPACE_TREE_KEY,
  ['dashboards'],
  questionKeys.all,
  RECENT_KEY,
  PUBLIC_LINKS_KEY,
  REPORTS_KEY,
  ALERTS_KEY,
];
