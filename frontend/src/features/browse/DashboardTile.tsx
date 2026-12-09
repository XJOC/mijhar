import { Link } from 'react-router';

import type { WorkspaceDashboard } from '../../api/types';
import { t } from '../../i18n';
import { seamedCellClass } from '../workspace/data/grids';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { useEditing } from './editing';
import { Mini } from './Mini';
import { NameForm } from './NameForm';
import { RowMenu } from './RowMenu';
import { StarButton } from './StarButton';
import { useRenameDashboard } from './useBrowseActions';
import { tileMeta } from './when';

interface DashboardTileProps {
  dashboard: WorkspaceDashboard;
  /** The muted lines under the name; the card count and the change time when left out. */
  lines?: readonly string[];
  /** The "…" menu: left out on the home page, whose tiles only star. */
  menu?: boolean;
}

/** The inline rename: the tile keeps its miniature and swaps the name for the field. */
function RenameTile({ dashboard }: { dashboard: WorkspaceDashboard }) {
  const { edit } = useEditing();
  const layout = useBoardLayout();
  const rename = useRenameDashboard();
  return (
    <li className={`${seamedCellClass} flex flex-col gap-2.5 p-3`}>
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
export function DashboardTile({ dashboard, lines, menu = true }: DashboardTileProps) {
  const { editing, edit, canEdit } = useEditing();
  const layout = useBoardLayout();
  const renaming = editing.kind === 'rename-dashboard' && editing.dashboardId === dashboard.id;
  const doomed = editing.kind === 'confirm-dashboard' && editing.dashboardId === dashboard.id;
  if (renaming) {
    return <RenameTile dashboard={dashboard} />;
  }
  const label = t('browse.actions_of').replace('{name}', dashboard.title);
  const menuGroups = [
    [
      { label: t('browse.rename'), icon: 'edit' as const, run: () => edit({ kind: 'rename-dashboard', dashboardId: dashboard.id }) },
      { label: t('browse.move_to'), icon: 'folder' as const, run: () => edit({ kind: 'move', dashboardId: dashboard.id }) },
    ],
    [{ label: t('browse.delete_dashboard'), danger: true, run: () => edit({ kind: 'confirm-dashboard', dashboardId: dashboard.id }) }],
  ];
  return (
    <li
      className={`${seamedCellClass} flex min-w-0 flex-col gap-2.5 p-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-accent max-phone:flex-row max-phone:items-center max-phone:gap-3 max-phone:py-2.5 max-phone:pe-1 ${doomed ? 'ring-1 ring-inset ring-down' : ''}`}
    >
      <Mini outline={dashboard.outline} layout={layout} className="max-phone:w-24 max-phone:shrink-0" />
      <div className="flex min-w-0 items-start gap-0.5 max-phone:flex-1 max-phone:items-center">
        <span className="flex min-w-0 flex-1 flex-col">
          <Link
            to={`/dashboards/${String(dashboard.id)}`}
            className="truncate font-medium text-ink no-underline outline-none after:absolute after:inset-0 after:content-['']"
          >
            {dashboard.title}
          </Link>
          {(lines ?? [tileMeta(dashboard)]).map((line) => (
            <small key={line} className="text-label text-muted text-pretty">
              {line}
            </small>
          ))}
        </span>
        <StarButton id={dashboard.id} title={dashboard.title} favorite={dashboard.favorite} className="relative z-10" />
        {canEdit && menu && <RowMenu label={label} groups={menuGroups} />}
      </div>
    </li>
  );
}
