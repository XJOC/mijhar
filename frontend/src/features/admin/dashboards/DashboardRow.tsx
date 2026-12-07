import { useState } from 'react';
import { Link } from 'react-router';

import { apiSend } from '../../../api/client';
import type { Dashboard, DashboardUpdate, DashboardView, WorkspaceDashboard } from '../../../api/types';
import { Button } from '../../../components/Button';
import { ConfirmAction } from '../../../components/ConfirmAction';
import { QueryView } from '../../../components/QueryView';
import { Skeleton } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { dashboardQueryKey, useDashboard } from '../../dashboards/useDashboard';
import { WORKSPACE_TREE_KEY } from '../../workspace/useWorkspaceTree';
import { useAdminMutation } from '../adminQueries';
import { DashboardForm } from './DashboardForm';
import { toDashboardUpdate } from './dashboardInput';

export function DashboardRow({ dashboard }: { dashboard: WorkspaceDashboard }) {
  const [editing, setEditing] = useState(false);
  const remove = useAdminMutation(
    () => apiSend<never>('DELETE', `/admin/dashboards/${String(dashboard.id)}`),
    [WORKSPACE_TREE_KEY, dashboardQueryKey(dashboard.id)],
  );

  return (
    <li className="flex flex-col gap-2 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <Link to={`/dashboards/${String(dashboard.id)}`} className="flex-1 text-accent-text underline">
          {dashboard.title}
        </Link>
        <Link to={`/admin/dashboards/${String(dashboard.id)}`} className="text-control text-accent-text underline">
          {t('editor.edit_widgets')}
        </Link>
        {!editing && <Button onClick={() => setEditing(true)}>{t('action.edit')}</Button>}
        <ConfirmAction
          label={t('action.delete')}
          question={t('dashboards.delete_question')}
          pending={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate(undefined)}
        />
      </div>
      {editing && <EditDashboard id={dashboard.id} onDone={() => setEditing(false)} />}
    </li>
  );
}

/** The tree carries titles only; the description and filters come from the dashboard itself. */
function EditDashboard({ id, onDone }: { id: number; onDone: () => void }) {
  const dashboard = useDashboard(id);
  return (
    <QueryView query={dashboard} loading={<Skeleton lines={2} />}>
      {(data) => <EditDashboardForm dashboard={data} onDone={onDone} />}
    </QueryView>
  );
}

function EditDashboardForm({ dashboard, onDone }: { dashboard: DashboardView; onDone: () => void }) {
  const update = useAdminMutation(
    (body: DashboardUpdate) => apiSend<Dashboard>('PUT', `/admin/dashboards/${String(dashboard.id)}`, body),
    [WORKSPACE_TREE_KEY, dashboardQueryKey(dashboard.id)],
  );
  return (
    <DashboardForm
      initial={{ title: dashboard.title, description: dashboard.description }}
      submitLabel={t('action.save')}
      pending={update.isPending}
      error={update.error}
      onSubmit={(form) => update.mutate(toDashboardUpdate(dashboard, form), { onSuccess: onDone })}
      onCancel={onDone}
    />
  );
}
