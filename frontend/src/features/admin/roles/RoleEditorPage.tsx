import { useParams } from 'react-router';

import { Breadcrumbs } from '../../../components/Breadcrumbs';
import { NotFound } from '../../../components/ErrorState';
import { SkeletonBar } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { FailedBox } from './FailedBox';
import { RoleEditor } from './RoleEditor';
import { useRoleData } from './useRoleData';

function Trail() {
  return <Breadcrumbs items={[{ label: t('admin.roles'), to: '/settings/roles' }]} />;
}

function Loading() {
  return (
    <div className="max-w-290">
      <Trail />
      <div role="status" aria-busy="true" aria-label={t('roles.editor_loading')} className="mt-3">
        <SkeletonBar className="h-6 w-60" />
        <div className="mt-3.5 grid grid-cols-3 gap-px rounded-md border border-seam bg-seam max-phone:grid-cols-1">
          {['w-7/10', 'w-1/2', 'w-3/5'].map((width) => (
            <div key={width} className="bg-panel px-3.5 py-4">
              <SkeletonBar className={width} />
            </div>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-[minmax(0,1fr)_288px] items-start gap-4 max-sheet:grid-cols-1">
          <div className="rounded-md border border-seam bg-panel">
            {['w-2/5', 'w-3/5', 'w-1/2', 'w-7/10', 'w-1/2', 'w-3/5', 'w-2/5'].map((width, row) => (
              <div key={row} className="border-b border-grid px-4 py-4 last:border-b-0">
                <SkeletonBar className={width} />
              </div>
            ))}
          </div>
          <div className="rounded-md border border-seam bg-panel px-3.5 py-4">
            <SkeletonBar className="w-3/5" />
            <SkeletonBar className="mt-3.5 w-4/5" />
          </div>
        </div>
      </div>
    </div>
  );
}

/** `/settings/roles/new` and `/settings/roles/:id`. Nothing of the role shows until all it is drawn from has come. */
export function RoleEditorPage() {
  const { id } = useParams();
  const loaded = useRoleData();
  if (loaded.status === 'loading') {
    return <Loading />;
  }
  if (loaded.status === 'error') {
    return (
      <div className="max-w-290">
        <Trail />
        <FailedBox title={t('roles.editor_failed_title')} text={t('roles.editor_failed')} onRetry={loaded.retry} />
      </div>
    );
  }
  const role = loaded.data.roles.find((item) => String(item.id) === id);
  if (id !== undefined && role === undefined) {
    return <NotFound message={t('state.not_found')} />;
  }
  // Keyed, so another role starts from its own draft.
  return <RoleEditor key={role?.id ?? 'new'} data={loaded.data} role={role} />;
}
