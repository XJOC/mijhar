import { useNavigate } from 'react-router';

import { apiSend } from '../../api/client';
import { ConfirmAction } from '../../components/ConfirmAction';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';

interface DeleteCardGroupProps {
  widgetId: number;
  dashboardId: number;
  /** Where the editor goes once the card is gone. */
  backTo: string;
}

/** "حذف البطاقة" at the foot of a looks-only settings column, where deleting is one of the few things left to do. */
export function DeleteCardGroup({ widgetId, dashboardId, backTo }: DeleteCardGroupProps) {
  const navigate = useNavigate();
  // Leaves before the dashboard is read again, which no longer holds the card.
  const remove = useAdminMutation(
    () => apiSend<never>('DELETE', `/admin/widgets/${String(widgetId)}`),
    [dashboardQueryKey(dashboardId), WORKSPACE_TREE_KEY],
    () => void navigate(backTo),
  );
  return (
    <section className="px-4 pt-2.5 pb-3">
      <ConfirmAction label={t('build.delete_card')} question={t('widgets.delete_question')} pending={remove.isPending} error={remove.error} onConfirm={() => remove.mutate(undefined)} />
    </section>
  );
}
