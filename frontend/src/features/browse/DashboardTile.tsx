import { Link } from 'react-router';

import type { WorkspaceDashboard } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { useGridShape } from '../workspace/data/grids';
import { useEditing } from './editing';
import { Mini } from './Mini';
import { NameForm } from './NameForm';
import { TileMenu } from './TileMenu';
import { StarButton } from './StarButton';
import { useRenameDashboard } from './useBrowseActions';
import { tileMeta } from './when';

interface DashboardTileProps {
  dashboard: WorkspaceDashboard;
  recent?: { folderId: number; place: string; when: string };
  /** The user builds in the dashboard's folder, so the tile has its "…" menu. The home page's tiles only star. */
  builds?: boolean;
}

/** A sibling of the stretched tile link so keyboard and pointer users can reach both destinations. */
export function TilePlace({ to, name, icon }: { to: string; name: string; icon: 'folder' | 'database' }) {
  return (
    <Link
      to={to}
      title={name}
      className="relative z-10 flex max-w-full items-center gap-1 self-start py-1 text-label max-phone:-my-1.5 max-phone:min-h-11 text-muted no-underline underline-offset-2 hover:text-accent-text hover:underline focus-visible:underline"
    >
      <Icon name={icon} size={14} className="shrink-0" />
      <span className="truncate">{name}</span>
    </Link>
  );
}

/** The inline rename: the tile keeps its miniature and swaps the name for the field. */
function RenameTile({ dashboard }: { dashboard: WorkspaceDashboard }) {
  const { edit } = useEditing();
  const layout = useBoardLayout();
  const { cell } = useGridShape();
  const rename = useRenameDashboard();
  return (
    <li className={`${cell} flex flex-col gap-3 p-3.5`}>
      <Mini outline={dashboard.outline} layout={layout} />
      <NameForm
        initial={dashboard.title}
        label={t('browse.dashboard_name')}
        submitLabel={t('action.save')}
        hint={t('browse.rename_hint')}
        pending={rename.isPending}
        error={rename.error}
        fill
        onSubmit={(title) => rename.mutate({ id: dashboard.id, title }, { onSuccess: () => edit({ kind: 'none' }) })}
        onCancel={() => edit({ kind: 'none' })}
      />
    </li>
  );
}

/**
 * A dashboard's own board, drawn small, with its name under it. The name is the
 * link and its box covers the whole tile, so the star and the menu sit above it.
 * Phones draw it as a row: the miniature 96px wide, then the name.
 */
export function DashboardTile({ dashboard, recent, builds = false }: DashboardTileProps) {
  const { editing } = useEditing();
  const layout = useBoardLayout();
  const { cell } = useGridShape();
  const renaming = editing.kind === 'rename-dashboard' && editing.dashboardId === dashboard.id;
  const doomed = editing.kind === 'confirm-dashboard' && editing.dashboardId === dashboard.id;
  if (renaming) {
    return <RenameTile dashboard={dashboard} />;
  }
  return (
    <li
      className={`${cell} flex min-w-0 flex-col gap-3 p-3.5 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-accent max-phone:flex-row max-phone:items-center max-phone:gap-3 max-phone:py-2.5 max-phone:pe-1 ${doomed ? 'ring-1 ring-inset ring-down' : ''}`}
    >
      <Mini outline={dashboard.outline} layout={layout} className="max-phone:w-24 max-phone:shrink-0" />
      <div className="flex min-w-0 items-start gap-0.5 max-phone:flex-1 max-phone:items-center">
        <span className="flex min-w-0 flex-1 flex-col">
          <Link
            to={`/dashboards/${String(dashboard.id)}`}
            className="line-clamp-2 text-title-card font-semibold text-ink no-underline outline-none after:absolute after:inset-0 after:content-['']"
          >
            {dashboard.title}
          </Link>
          {recent && <TilePlace to={`/folders/${String(recent.folderId)}`} name={recent.place} icon="folder" />}
          <small className="text-label text-muted text-pretty">
            {recent ? t('home.opened').replace('{when}', recent.when) : tileMeta(dashboard)}
          </small>
        </span>
        <StarButton id={dashboard.id} title={dashboard.title} favorite={dashboard.favorite} className="relative z-10" />
        {builds && <TileMenu dashboard={dashboard} />}
      </div>
    </li>
  );
}
