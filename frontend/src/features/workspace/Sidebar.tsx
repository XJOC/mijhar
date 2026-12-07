import type { Me } from '../../api/types';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { ThemeToggle } from '../../components/ThemeToggle';
import { t } from '../../i18n';
import { AdminNav } from '../admin/AdminNav';
import { LogoutButton } from '../auth/LogoutButton';
import { ProjectTree } from './ProjectTree';
import { useWorkspaceTree } from './useWorkspaceTree';

interface SidebarProps {
  id: string;
  user: Me;
  /** Only matters below `md`, where the sidebar is hidden until the menu button opens it. */
  open: boolean;
}

export function Sidebar({ id, user, open }: SidebarProps) {
  const tree = useWorkspaceTree();
  const narrow = open ? 'fixed inset-y-0 start-0 z-30 flex' : 'hidden';

  return (
    <aside
      id={id}
      className={`${narrow} w-64 shrink-0 flex-col border-e border-seam bg-panel md:static md:z-auto md:flex`}
    >
      <div className="px-4 py-4 text-headline font-semibold">{t('app.name')}</div>
      <nav aria-label={t('workspace.nav')} className="flex-1 overflow-y-auto px-2 pb-4">
        <QueryView
          query={tree}
          empty={{ when: (data) => data.projects.length === 0, message: t('workspace.empty') }}
          loading={<Skeleton lines={6} />}
        >
          {(data) => <ProjectTree projects={data.projects} />}
        </QueryView>
      </nav>
      {user.role === 'admin' && <AdminNav />}
      <div className="flex flex-col gap-2 border-t border-seam px-4 py-4">
        <span className="truncate text-control" title={user.email}>
          {user.name}
        </span>
        <div className="flex items-center gap-2">
          <LogoutButton />
          <ThemeToggle />
        </div>
      </div>
    </aside>
  );
}
