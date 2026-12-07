import type { Me } from '../../api/types';
import { ErrorState } from '../../components/ErrorState';
import { Icon } from '../../components/icons';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { FolderTree } from './FolderTree';
import { SectionNav } from './SectionNav';
import type { CurrentProject } from './useCurrentProject';

interface SidebarProps {
  id: string;
  user: Me;
  current: CurrentProject;
  /** Only matters at 760px and below, where the tree is a drawer. */
  open: boolean;
  /** No column above 760px; the tree is reachable only as the phone drawer. */
  drawerOnly: boolean;
  onClose: () => void;
}

function TreeBody({ user, current }: Pick<SidebarProps, 'user' | 'current'>) {
  const { tree, project } = current;
  if (tree.isPending) {
    return <Skeleton lines={6} />;
  }
  if (tree.isError) {
    return <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />;
  }
  return (
    <>
      <SectionNav user={user} project={project} />
      {project === null ? (
        <p className="px-2.5 text-label text-muted">{t('workspace.empty')}</p>
      ) : (
        <FolderTree key={project.id} folders={project.folders} dashboardId={current.dashboardId} />
      )}
    </>
  );
}

/** The start-side tree: sections, then folders, then the credit at the foot. */
export function Sidebar({ id, user, current, open, drawerOnly, onClose }: SidebarProps) {
  const drawer = open ? 'max-phone:translate-x-0' : 'max-phone:invisible max-phone:translate-x-full rtl:max-phone:translate-x-full ltr:max-phone:-translate-x-full';
  return (
    <nav
      id={id}
      aria-label={t('workspace.nav')}
      className={`flex flex-col gap-4.5 overflow-auto border-e border-seam bg-bg px-2.5 py-3 text-control max-phone:fixed max-phone:inset-y-0 max-phone:start-0 max-phone:z-20 max-phone:w-[min(300px,86vw)] max-phone:border-seam-strong max-phone:transition-[translate,visibility] max-phone:duration-240 max-phone:ease-standard ${drawer} ${drawerOnly ? 'phone:hidden' : ''}`}
    >
      <button
        type="button"
        aria-label={t('workspace.close_menu')}
        onClick={onClose}
        className="hidden size-8 shrink-0 place-items-center self-start rounded-sm text-ink-2 hover:bg-panel-2 max-phone:grid"
      >
        <Icon name="close" />
      </button>
      <TreeBody user={user} current={current} />
      <p className="mt-auto px-2.5 text-label text-muted">{t('workspace.credit')}</p>
    </nav>
  );
}
