import { useLocation } from 'react-router';

import type { WorkspaceTree } from '../../api/types';
import { ErrorState } from '../../components/ErrorState';
import { Skeleton } from '../../components/Skeleton';
import { Icon } from '../../components/icons';
import { t, type MessageKey } from '../../i18n';
import { routePlace } from './currentProject';
import { DashboardsTree } from './DashboardsTree';
import { DataTree } from './DataTree';
import type { SectionId } from './pageLayout';
import { browsableProjects } from './sections';
import { SettingsMenu } from './SettingsMenu';
import type { useWorkspaceTree } from './useWorkspaceTree';

type Tree = ReturnType<typeof useWorkspaceTree>;

const HEADING: Record<SectionId, MessageKey> = {
  home: 'nav.home',
  dashboards: 'nav.dashboards',
  data: 'nav.data',
  settings: 'nav.settings',
};

function Body({ section, tree }: { section: SectionId; tree: Tree }) {
  const { pathname, search } = useLocation();
  const place = routePlace(pathname, search);
  if (section === 'settings') {
    return <SettingsMenu />;
  }
  if (tree.isPending) {
    return <Skeleton lines={6} />;
  }
  if (tree.isError) {
    return <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />;
  }
  const data: WorkspaceTree = tree.data;
  return section === 'data' ? (
    <DataTree projects={browsableProjects(data)} place={place} />
  ) : (
    <DashboardsTree projects={data.projects} dashboardId={place.dashboardId} />
  );
}

interface ContextColumnProps {
  section: SectionId;
  tree: Tree;
  onHide: () => void;
  /** Hidden by the person: above 760px the column is not drawn; the phone drawer still holds it. */
  hidden: boolean;
}

/**
 * The column of a work page: the section's name over its tree, with the
 * credit at the foot past a seam. At 760px and below it is the lower part of
 * the drawer, which drops the head and the foot.
 */
export function ContextColumn({ section, tree, onHide, hidden }: ContextColumnProps) {
  return (
    <nav
      aria-label={t(HEADING[section])}
      className={`flex min-h-0 flex-col border-e border-seam bg-bg text-control max-phone:flex-1 max-phone:border-e-0 ${hidden ? 'phone:hidden' : ''}`}
    >
      <div className="flex h-11 shrink-0 items-center ps-4 pe-2 max-phone:hidden">
        <span className="text-control font-semibold">{t(HEADING[section])}</span>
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
      <div className="min-h-0 flex-1 overflow-auto overscroll-contain px-2.5 pb-3 max-phone:pt-2">
        <Body section={section} tree={tree} />
      </div>
      <p className="shrink-0 border-t border-seam px-4 pt-2.5 pb-3 text-label text-muted max-phone:hidden">{t('workspace.credit')}</p>
    </nav>
  );
}
