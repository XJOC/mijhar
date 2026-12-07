import { useState } from 'react';
import { NavLink } from 'react-router';

import type { WorkspaceFolder } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { dashboardItemClass, groupLabelClass, navItemClass } from './navStyles';

interface FolderTreeProps {
  folders: WorkspaceFolder[];
  /** The dashboard on screen; its folder starts open. */
  dashboardId: number | null;
}

function startsOpen(folders: WorkspaceFolder[], dashboardId: number | null): Set<number> {
  const holder = folders.find((folder) => folder.dashboards.some((dashboard) => dashboard.id === dashboardId));
  const first = holder ?? folders[0];
  return new Set(first === undefined ? [] : [first.id]);
}

function FolderItem({ folder, open, onToggle }: { folder: WorkspaceFolder; open: boolean; onToggle: () => void }) {
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={onToggle} className={`${navItemClass} gap-2 font-medium text-ink`}>
        <Icon
          name={open ? 'chevronDown' : 'chevronForward'}
          className={`text-muted ${open ? '' : 'rtl:-scale-x-100'}`}
        />
        <span className="min-w-0 flex-1 truncate">{folder.name}</span>
        <span className="font-mono text-mono-small text-muted" aria-label={t('workspace.folder_count')}>
          {folder.dashboards.length}
        </span>
      </button>
      {open && (
        <ul className="ps-5.5">
          {folder.dashboards.map((dashboard) => (
            <li key={dashboard.id}>
              <NavLink to={`/dashboards/${String(dashboard.id)}`} className={dashboardItemClass}>
                <span className="truncate">{dashboard.title}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** One level of folders, each opening to its dashboards. */
export function FolderTree({ folders, dashboardId }: FolderTreeProps) {
  const [open, setOpen] = useState(() => startsOpen(folders, dashboardId));

  function toggle(id: number) {
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });
  }

  if (folders.length === 0) {
    return null;
  }
  return (
    <div>
      <h2 className={groupLabelClass}>{t('workspace.folders')}</h2>
      <ul className="flex flex-col">
        {folders.map((folder) => (
          <FolderItem key={folder.id} folder={folder} open={open.has(folder.id)} onToggle={() => toggle(folder.id)} />
        ))}
      </ul>
    </div>
  );
}
