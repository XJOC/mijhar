import type { ReactNode } from 'react';
import { Link } from 'react-router';

import type { WorkspaceDashboard, WorkspaceFolder } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import type { RoutePlace } from './currentProject';
import { Monogram } from './Monogram';
import { countClass, folderItemClass, leafItemClass, projectItemClass } from './navStyles';
import { Branch, Branches } from './TreeRows';
import { dashboardCount, folderKey, traces } from './treeModel';
import type { Open } from './useOpen';

export interface TreeContext {
  place: RoutePlace;
  /** The folders on the way to the open dashboard or folder: their rows are on the location trace. */
  way: ReadonlySet<number>;
  open: Open;
  filtering: boolean;
  /** Mark the folder where building starts; an admin builds everywhere, so theirs are not marked. */
  marks: boolean;
}

function DashboardLeaf({ dashboard, current }: { dashboard: WorkspaceDashboard; current: boolean }) {
  return (
    <Link to={`/dashboards/${String(dashboard.id)}`} aria-current={current ? 'page' : undefined} title={dashboard.title} className={leafItemClass}>
      <Icon name="grid" size={16} className="shrink-0" />
      <span className="truncate">{dashboard.title}</span>
    </Link>
  );
}

/**
 * What is directly in a folder: its folders, then its dashboards. `hung` is
 * false for the single project, which no row can close: on its own page the
 * dashboards are left to the page.
 */
export function FolderContents({ folder, context, hung }: { folder: WorkspaceFolder; context: TreeContext; hung: boolean }) {
  const { place, way } = context;
  const under = folder.can_build === true;
  const dashboards = !context.filtering && !hung && place.folderId === folder.id ? [] : folder.dashboards;
  const rows: { key: string; onWay: boolean; node: ReactNode }[] = [
    ...folder.folders.map((inner) => ({
      key: folderKey(inner.id),
      onWay: way.has(inner.id),
      node: <FolderBranch folder={inner} context={context} parentBuilds={under} />,
    })),
    ...dashboards.map((dashboard) => ({
      key: `dashboard:${String(dashboard.id)}`,
      onWay: dashboard.id === place.dashboardId,
      node: <DashboardLeaf dashboard={dashboard} current={dashboard.id === place.dashboardId} />,
    })),
  ];
  if (!hung) {
    return (
      <ul>
        {rows.map((row) => (
          <li key={row.key}>{row.node}</li>
        ))}
      </ul>
    );
  }
  const marks = traces(rows.length, rows.findIndex((row) => row.onWay));
  return (
    <Branches>
      {rows.map((row, index) => (
        <Branch key={row.key} trace={marks[index] ?? 'none'}>
          {row.node}
        </Branch>
      ))}
    </Branches>
  );
}

/** The build mark on the folder where building starts: what is under it needs no mark of its own. */
export function BuildMark() {
  return (
    <span role="img" aria-label={t('build.starts')} title={t('build.starts')} className="grid shrink-0 place-items-center text-accent-text">
      <Icon name="build" size={16} />
    </span>
  );
}

interface FolderBranchProps {
  folder: WorkspaceFolder;
  context: TreeContext;
  top?: boolean;
  parentBuilds?: boolean;
}

/**
 * A folder row: the name opens its page, and the chevron over the row's start
 * opens and closes what is in it. A project carries its monogram.
 */
export function FolderBranch({ folder, context, top = false, parentBuilds = false }: FolderBranchProps) {
  const { place, open } = context;
  const key = folderKey(folder.id);
  const expandable = folder.folders.length > 0 || folder.dashboards.length > 0;
  const expanded = expandable && open.isOpen(key);
  return (
    <>
      <div className="relative">
        <Link
          to={`/folders/${String(folder.id)}`}
          aria-current={place.folderId === folder.id ? 'page' : undefined}
          title={folder.name}
          className={top ? projectItemClass : folderItemClass}
        >
          {top ? <Monogram name={folder.name} /> : <Icon name="folder" size={16} className="shrink-0 text-muted" />}
          <span className="min-w-0 flex-1 truncate">{folder.name}</span>
          {context.marks && folder.can_build === true && !parentBuilds && <BuildMark />}
          <span className={countClass} aria-label={t('workspace.folder_count')}>
            {dashboardCount(folder)}
          </span>
        </Link>
        {expandable && !context.filtering && (
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={t(expanded ? 'tree.collapse' : 'tree.expand').replace('{name}', folder.name)}
            onClick={() => open.toggle(key)}
            // Keep the phone hit area inside the link's start padding so its icon opens the page.
            className={`absolute top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-sm text-muted transition-colors duration-150 ease-standard hover:text-ink max-phone:size-11 ${top ? 'start-1 max-phone:start-0' : 'start-0'}`}
          >
            <Icon name={expanded ? 'chevronDown' : 'chevronForward'} size={16} className={`max-phone:size-5 ${expanded ? '' : 'rtl:-scale-x-100'}`} />
          </button>
        )}
      </div>
      {expanded && <FolderContents folder={folder} context={context} hung />}
    </>
  );
}
