import { useRef } from 'react';
import { Link, useLocation } from 'react-router';

import type { Me } from '../../api/types';
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { routePlace } from './currentProject';
import { DataTree } from './DataTree';
import { Favorites } from './Favorites';
import { leafItemClass } from './navStyles';
import { ProjectsTree } from './ProjectsTree';
import { SettingsGroup } from './SettingsGroup';
import { useRevealCurrent } from './useRevealCurrent';
import type { useWorkspaceTree } from './useWorkspaceTree';

type Tree = ReturnType<typeof useWorkspaceTree>;

/** The places the tree holds: favorites, projects with their folders, databases. */
function Places({ tree, canCreate }: { tree: Tree; canCreate: boolean }) {
  const { pathname, search } = useLocation();
  if (tree.isPending) {
    return <Skeleton lines={6} />;
  }
  if (tree.isError) {
    return <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />;
  }
  const place = routePlace(pathname, search);
  const { projects, databases } = tree.data;
  return (
    <>
      <Favorites projects={projects} />
      <ProjectsTree projects={projects} place={place} canCreate={canCreate} />
      {databases.length > 0 && <DataTree databases={databases} place={place} />}
    </>
  );
}

interface SidebarProps {
  user: Me;
  tree: Tree;
  onHide: () => void;
  /** Hidden by the person: above 760px it is not drawn; the phone drawer still holds it. */
  hidden: boolean;
}

/**
 * The one sidebar (DESIGN.md, Navigation): home, favorites, projects with
 * their folders, databases, and settings at the foot for admins, with the
 * credit under a seam. At 760px and below it is the body of the drawer, which
 * drops its head and the credit.
 */
export function Sidebar({ user, tree, onHide, hidden }: SidebarProps) {
  const { pathname } = useLocation();
  const body = useRef<HTMLDivElement>(null);
  useRevealCurrent(body, pathname);
  return (
    <nav
      aria-label={t('nav.sidebar')}
      className={`flex min-h-0 flex-col border-e border-seam bg-bg text-control max-phone:flex-1 max-phone:border-e-0 ${hidden ? 'phone:hidden' : ''}`}
    >
      <div className="flex h-11 shrink-0 items-center ps-4 pe-2 max-phone:hidden">
        <span className="text-control font-semibold">{t('nav.sidebar')}</span>
        <button
          type="button"
          aria-label={t('column.hide')}
          title={t('column.hide')}
          onClick={onHide}
          className="ms-auto grid size-6.5 place-items-center rounded-sm text-ink-2 transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink"
        >
          <Icon name="panelStart" className="ltr:-scale-x-100" />
        </button>
      </div>
      <div ref={body} className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-auto overscroll-contain px-2.5 pb-3 max-phone:pt-2">
        <Link to="/" aria-current={pathname === '/' ? 'page' : undefined} className={leafItemClass}>
          <Icon name="home" size={16} />
          {t('nav.home')}
        </Link>
        <Places tree={tree} canCreate={user.role === 'admin'} />
      </div>
      {user.role === 'admin' && (
        <div className="max-h-[45%] shrink-0 overflow-auto border-t border-seam px-2.5 py-2">
          <SettingsGroup />
        </div>
      )}
      <p className="shrink-0 border-t border-seam px-4 pt-2.5 pb-3 text-label text-muted max-phone:hidden">{t('workspace.credit')}</p>
    </nav>
  );
}
