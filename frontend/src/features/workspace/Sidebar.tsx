import { useQuery } from '@tanstack/react-query';

import { apiGet } from '../../api/client';
import type { Me, WorkspaceTree } from '../../api/types';
import { QueryView } from '../../components/QueryView';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { LogoutButton } from '../auth/LogoutButton';
import { ProjectTree } from './ProjectTree';

interface SidebarProps {
  user: Me;
}

export function Sidebar({ user }: SidebarProps) {
  const tree = useQuery({
    queryKey: ['workspace', 'tree'],
    queryFn: ({ signal }) => apiGet<WorkspaceTree>('/workspace/tree', signal),
  });

  return (
    <aside className="flex w-64 shrink-0 flex-col border-e border-border bg-surface-raised">
      <div className="px-4 py-4 text-xl font-semibold">{t('app.name')}</div>
      <nav aria-label={t('workspace.nav')} className="flex-1 overflow-y-auto px-2 pb-4">
        <QueryView
          query={tree}
          empty={{ when: (data) => data.projects.length === 0, message: t('workspace.empty') }}
          loading={<Skeleton lines={6} />}
        >
          {(data) => <ProjectTree projects={data.projects} />}
        </QueryView>
      </nav>
      <div className="flex flex-col gap-2 border-t border-border px-4 py-4">
        <span className="truncate text-sm" title={user.email}>
          {user.name}
        </span>
        <LogoutButton />
      </div>
    </aside>
  );
}
