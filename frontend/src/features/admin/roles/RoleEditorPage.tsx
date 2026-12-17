import { useParams } from 'react-router';

import { NotFound } from '../../../components/ErrorState';
import { Icon } from '../../../components/icons';
import { SkeletonBar } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { FailedBox } from './FailedBox';
import { RoleEditor } from './RoleEditor';
import { roleLabel } from './roleName';
import { RoleTrail } from './RoleTrail';
import { useRoleData } from './useRoleData';


function Loading() {
  return (
    <div className="max-w-290">
      <RoleTrail />
      <div role="status" aria-busy="true" aria-label={t('roles.editor_loading')} className="mt-3">
        <SkeletonBar className="h-6 w-60 max-w-full" />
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

/** The admin role holds every permission, so there is nothing to write: it is read, locked. */
function AdminRole({ name }: { name: string }) {
  return (
    <div className="max-w-290">
      <RoleTrail name={name} />
      <div className="mt-4 flex flex-col gap-2 rounded-md border border-seam bg-panel px-5 py-7">
        <h1 className="flex items-center gap-2 text-title font-semibold">
          <Icon name="lock" className="text-muted" />
          {t('roles.admin_title')}
        </h1>
        <p className="max-w-[60ch] text-control text-ink-2 text-pretty">{t('roles.admin_text')}</p>
      </div>
    </div>
  );
}

/** `/settings/people/roles/new` and `…/:id`. Nothing of the role shows until all it is drawn from has come. */
export function RoleEditorPage() {
  const { id } = useParams();
  const loaded = useRoleData();
  if (loaded.status === 'loading') {
    return <Loading />;
  }
  if (loaded.status === 'error') {
    return (
      <div className="max-w-290">
        <RoleTrail />
        <FailedBox title={t('roles.editor_failed_title')} text={t('roles.editor_failed')} onRetry={loaded.retry} />
      </div>
    );
  }
  const role = loaded.data.roles.find((item) => String(item.id) === id);
  if (id !== undefined && role === undefined) {
    return <NotFound message={t('state.not_found')} />;
  }
  if (role?.is_admin === true) {
    return <AdminRole name={roleLabel(role)} />;
  }
  // Keyed, so another role starts from its own draft.
  return <RoleEditor key={role?.id ?? 'new'} data={loaded.data} role={role} />;
}
