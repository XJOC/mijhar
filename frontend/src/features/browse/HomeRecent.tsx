import { Link } from 'react-router';

import type { RecentView } from '../../api/navigation';
import type { WorkspaceDashboard, WorkspaceTree } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { tablesPath } from '../explorer/schema';
import { useGridShape } from '../workspace/data/grids';
import { Monogram } from '../workspace/Monogram';
import { allDashboards, folderOf } from '../workspace/treeModel';
import { placeLine } from './browseModel';
import { DashboardTile, TilePlace } from './DashboardTile';
import { agoWords } from './when';

/** Three across, two at 1240px and below, one on phones. */
export const RECENT_COLUMNS = 'grid-cols-3 max-sheet:grid-cols-2 max-phone:grid-cols-1';

/** How many of the first projects the empty state offers as links. */
const START_PROJECTS = 3;

export type RecentCard =
  | { kind: 'dashboard'; key: string; dashboard: WorkspaceDashboard; folderId: number; place: string; when: string }
  | { kind: 'table'; key: string; table: string; projectId: number; place: string; when: string };

/** The recent list as cards. What the tree no longer holds is left out. */
export function recentCards(recent: readonly RecentView[], tree: WorkspaceTree): RecentCard[] {
  const single = tree.projects.length === 1;
  const dashboards = new Map(allDashboards(tree.projects).map((placed) => [placed.dashboard.id, placed]));
  return recent.flatMap((view): RecentCard[] => {
    if (view.kind === 'dashboard') {
      const found = dashboards.get(view.id);
      if (found === undefined) {
        return [];
      }
      return [{ kind: 'dashboard', key: `d${String(view.id)}`, dashboard: found.dashboard, folderId: folderOf(found.path).id, place: placeLine(found.path, single), when: agoWords(view.viewed_at) }];
    }
    const database = tree.databases.find((item) => item.id === view.project_id);
    if (database === undefined) {
      return [];
    }
    return [{ kind: 'table', key: `t${String(view.project_id)}:${view.table}`, table: view.table, projectId: database.id, place: database.name, when: agoWords(view.viewed_at) }];
  });
}

/** A table: the same 5:2 frame as a board, holding the table mark, then the name in monospace and its database. */
function TableTile({ card }: { card: Extract<RecentCard, { kind: 'table' }> }) {
  const { cell } = useGridShape();
  return (
    <li
      className={`${cell} flex min-w-0 flex-col gap-2.5 p-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-accent max-phone:flex-row max-phone:items-center max-phone:gap-3 max-phone:py-2.5`}
    >
      <span aria-hidden="true" className="grid aspect-[5/2] place-items-center rounded-sm border border-seam bg-bg text-muted max-phone:w-24 max-phone:shrink-0">
        <Icon name="table" size={22} />
      </span>
      <span className="flex min-w-0 flex-col">
        <Link
          to={`/data/${String(card.projectId)}/${encodeURIComponent(card.table)}`}
          className="truncate font-medium text-ink no-underline outline-none after:absolute after:inset-0 after:content-['']"
        >
          <bdi dir="ltr" className="font-mono text-figure">
            {card.table}
          </bdi>
        </Link>
        <TilePlace to={tablesPath(card.projectId)} name={card.place} icon="database" />
        <small className="text-label text-muted">{t('home.opened').replace('{when}', card.when)}</small>
      </span>
    </li>
  );
}

/** Nothing opened yet: the way to start is the sidebar, and the first projects are one click here. */
function Empty({ tree }: { tree: WorkspaceTree }) {
  const first = tree.projects.slice(0, START_PROJECTS);
  return (
    <div className="rounded-md border border-seam bg-panel px-4.5 py-5.5 text-control text-ink-2">
      <p>{t('home.recent_none')}</p>
      <p className="mt-1 text-label text-muted">{t('home.recent_none_hint')}</p>
      {first.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {first.map((project) => (
            <li key={project.id}>
              <Link
                to={`/folders/${String(project.id)}`}
                className="flex items-center gap-2 rounded-sm border border-seam bg-bg py-1 ps-1.5 pe-3 text-ink no-underline transition-colors duration-150 ease-standard hover:bg-panel-2"
              >
                <Monogram name={project.name} />
                {project.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function HomeRecent({ recent, tree }: { recent: readonly RecentView[]; tree: WorkspaceTree }) {
  const { grid } = useGridShape();
  const cards = recentCards(recent, tree);
  if (cards.length === 0) {
    return <Empty tree={tree} />;
  }
  return (
    <ul className={`${grid} ${RECENT_COLUMNS}`}>
      {cards.map((card) =>
        card.kind === 'dashboard' ? (
          <DashboardTile key={card.key} dashboard={card.dashboard} recent={card} />
        ) : (
          <TableTile key={card.key} card={card} />
        ),
      )}
    </ul>
  );
}
