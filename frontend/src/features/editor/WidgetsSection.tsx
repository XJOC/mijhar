import { Link } from 'react-router';

import { apiSend } from '../../api/client';
import type { DashboardView, Widget } from '../../api/types';
import { buttonClass } from '../../components/Button';
import { RequestError } from '../../components/form';
import { t } from '../../i18n';
import { AdminSection } from '../admin/AdminPage';
import { useAdminMutation } from '../admin/adminQueries';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { WidgetRow } from './WidgetRow';
import { moveWidget, type WidgetChange } from './widgetList';

/** The dashboard's widgets in the order the viewer sees them. */
export function WidgetsSection({ dashboard }: { dashboard: DashboardView }) {
  const invalidate = [dashboardQueryKey(dashboard.id), WORKSPACE_TREE_KEY];
  const save = useAdminMutation(
    (changes: WidgetChange[]) =>
      Promise.all(changes.map((change) => apiSend<Widget>('PUT', `/admin/widgets/${String(change.id)}`, change.body))),
    invalidate,
  );
  const widgets = dashboard.widgets;

  return (
    <AdminSection title={t('widgets.title')}>
      {widgets.length === 0 ? (
        <p className="text-control text-muted">{t('widgets.empty')}</p>
      ) : (
        <ol className="flex flex-col divide-y divide-seam">
          {widgets.map((widget, index) => (
            <WidgetRow
              key={widget.id}
              widget={widget}
              invalidate={invalidate}
              first={index === 0}
              last={index === widgets.length - 1}
              saving={save.isPending}
              onSave={(changes) => save.mutate(changes)}
              onMove={(step) => save.mutate(moveWidget(widgets, index, step))}
            />
          ))}
        </ol>
      )}
      <RequestError error={save.error} />
      <Link
        to={`/admin/dashboards/${String(dashboard.id)}/widgets/new`}
        className={`${buttonClass('primary')} self-start no-underline`}
      >
        {t('widgets.add')}
      </Link>
    </AdminSection>
  );
}
