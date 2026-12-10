import { useNavigate } from 'react-router';

import { apiSend } from '../../api/client';
import type { DashboardView, Widget, WidgetUpdate } from '../../api/types';
import { useAdminMutation } from '../admin/adminQueries';
import { settleSize } from '../dashboards/arrange/resize';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { saveLastDatabase } from './startingDatabase';
import type { CardAccess } from './useBuilderCard';
import type { DraftSave } from './useCardDraft';
import { sentCard, toNewWidget, toWidgetBody, type WidgetForm } from './widgetInput';

/** POST for a new card, PUT for a saved one, then back to `backTo`. */
export function useSaveCard(dashboard: DashboardView, widget: Widget | null, newCardTab: number | null, access: CardAccess, backTo: string): DraftSave {
  const navigate = useNavigate();
  const sent = <T extends WidgetUpdate>(body: T) => sentCard(body, access);
  const save = useAdminMutation(
    async (form: WidgetForm) => {
      if (widget === null) {
        return apiSend<Widget>('POST', '/admin/widgets', sent(toNewWidget(dashboard.id, form, dashboard.widgets, newCardTab)));
      }
      await settleSize(dashboard.id, dashboard.widgets, widget.id, form);
      return apiSend<Widget>('PUT', `/admin/widgets/${String(widget.id)}`, sent(toWidgetBody(widget, form)));
    },
    // The viewer's cached runs of this widget (widgetRunKey) would show the old SQL's answer.
    [dashboardQueryKey(dashboard.id), WORKSPACE_TREE_KEY, ...(widget === null ? [] : [['widgets', widget.id]])],
  );
  return {
    pending: save.isPending,
    error: save.error,
    run: (form) =>
      save.mutate(form, {
        onSuccess: () => {
          saveLastDatabase(form.project_id);
          void navigate(backTo);
        },
      }),
  };
}
