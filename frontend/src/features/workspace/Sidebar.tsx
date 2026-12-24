import { useRef } from 'react';
import { Link, useLocation } from 'react-router';

import type { Me } from '../../api/types';
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { routePlace } from './currentProject';
import { DatabasesLink } from './DatabasesLink';
import { Favorites } from './Favorites';
import { leafItemClass, navItemClass } from './navStyles';
import { ProjectsTree } from './ProjectsTree';
import { SettingsMenu } from './SettingsMenu';
import { isSettingsPath } from './settingsPages';
import { buildsSomewhere, seesDatabases } from './treeModel';
import { useRevealCurrent } from './useRevealCurrent';
import type { useWorkspaceTree } from './useWorkspaceTree';

type Tree = ReturnType<typeof useWorkspaceTree>;

/** The places the tree holds: favorites, projects with their folders, and the way to the databases. */
function Places({ tree, admin }: { tree: Tree; admin: boolean }) {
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
      <ProjectsTree projects={projects} place={place} canCreate={admin} />
      {seesDatabases(databases, admin) && (
        <div className="border-t border-seam pt-3">
          <DatabasesLink />
        </div>
      )}
    </>
  );
}

function HomeLink() {
  const { pathname } = useLocation();
  return (
    <Link to="/" aria-current={pathname === '/' ? 'page' : undefined} className={leafItemClass}>
      <Icon name="home" />
      {t('nav.home')}
    </Link>
  );
}

/** The sidebar's first row: home, or the way back to it on the settings pages, then the button that hides the sidebar. */
function Head({ settings, onHide }: { settings: boolean; onHide: () => void }) {
  return (
    <div className="flex shrink-0 items-center gap-1 px-2.5 pt-4.5 pb-1 max-phone:pt-2">
      {settings ? <BackHome /> : <HomeLink />}
      <button
        type="button"
        aria-label={t('column.hide')}
        title={t('column.hide')}
        onClick={onHide}
        className="grid size-control shrink-0 place-items-center rounded-sm text-ink-2 transition-colors duration-150 ease-standard hover:bg-nav-hover hover:text-ink max-phone:hidden"
      >
        <Icon name="panelStart" className="ltr:-scale-x-100" />
      </button>
    </div>
  );
}

/** The way out of the settings pages, in the sidebar's head. */
function BackHome() {
  return (
    <Link to="/" className={navItemClass}>
      <Icon name="chevronForward" className="ltr:-scale-x-100" />
      <span className="truncate">{t('action.home')}</span>
    </Link>
  );
}

/** The seamed foot: the way to the trash for whoever builds somewhere, then the credit, which phones drop. */
function Foot({ trash }: { trash: boolean }) {
  const { pathname } = useLocation();
  return (
    <div className={`shrink-0 border-t border-seam ${trash ? '' : 'max-phone:hidden'}`}>
      {trash && (
        <div className="px-2.5 pt-1.5 max-phone:pb-1.5">
          <Link to="/trash" aria-current={pathname === '/trash' ? 'page' : undefined} className={leafItemClass}>
            <Icon name="trash" />
            {t('trash.title')}
          </Link>
        </div>
      )}
      <p className="px-4.5 pt-2.5 pb-3 text-label text-muted max-phone:hidden">{t('workspace.credit')}</p>
    </div>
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
 * their folders and the databases link, with the trash and the credit under a
 * seam. On the settings pages it holds the settings alone, under a way back home. At 760px
 * and below it is the body of the drawer, which drops the credit and the hide
 * button.
 */
export function Sidebar({ user, tree, onHide, hidden }: SidebarProps) {
  const { pathname } = useLocation();
  const body = useRef<HTMLDivElement>(null);
  useRevealCurrent(body, pathname);
  const settings = user.role === 'admin' && isSettingsPath(pathname);
  return (
    <nav
      aria-label={t('nav.sidebar')}
      className={`flex min-h-0 flex-col bg-bg text-control max-phone:flex-1 ${hidden ? 'phone:hidden' : ''}`}
    >
      <Head settings={settings} onHide={onHide} />
      <div ref={body} className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto overscroll-contain px-2.5 pt-3 pb-3">
        {settings ? <SettingsMenu /> : <Places tree={tree} admin={user.role === 'admin'} />}
      </div>
      <Foot trash={!settings && (user.role === 'admin' || buildsSomewhere(tree.data?.projects ?? []))} />
    </nav>
  );
}
