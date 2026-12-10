// "آخر ما فتحته": what the server noted (GET /me/recent), placed by the
// workspace tree, so it shows before the index arrives.
import type { RecentView } from '../../api/navigation';
import type { WorkspaceTree } from '../../api/types';
import { recentCards } from '../browse/HomeRecent';
import type { Row } from './rows';

export function recentRows(recent: readonly RecentView[], tree: WorkspaceTree): Row[] {
  return recentCards(recent, tree).map((card): Row =>
    card.kind === 'dashboard'
      ? { kind: 'dashboard', key: card.key, id: card.dashboard.id, name: card.dashboard.title, location: card.place, context: false }
      : { kind: 'table', key: card.key, databaseId: card.projectId, name: card.table, location: card.place },
  );
}
