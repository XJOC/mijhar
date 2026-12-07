import { apiSend } from '../../api/client';
import type { Dashboard, DashboardView } from '../../api/types';
import { Field, inputClass, RequestError } from '../../components/form';
import { t } from '../../i18n';
import { AdminSection } from '../admin/AdminPage';
import { useAdminMutation } from '../admin/adminQueries';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { LAYOUT_LABEL, LAYOUTS, toLayout, toLayoutUpdate } from './layoutInput';

/** How the board draws its cards: touching with seams, or apart with their own frames. */
export function LayoutSection({ dashboard }: { dashboard: DashboardView }) {
  const save = useAdminMutation(
    (layout: Dashboard['layout']) =>
      apiSend<Dashboard>('PUT', `/admin/dashboards/${String(dashboard.id)}`, toLayoutUpdate(dashboard, layout)),
    [dashboardQueryKey(dashboard.id)],
  );
  return (
    <AdminSection title={t('layout.title')}>
      <Field label={t('layout.label')} hint={t('layout.hint')}>
        {(props) => (
          <select
            {...props}
            value={dashboard.layout}
            disabled={save.isPending}
            onChange={(event) => {
              const layout = toLayout(event.target.value);
              if (layout !== undefined) {
                save.mutate(layout);
              }
            }}
            className={`${inputClass} max-w-xs`}
          >
            {LAYOUTS.map((layout) => (
              <option key={layout} value={layout}>
                {t(LAYOUT_LABEL[layout])}
              </option>
            ))}
          </select>
        )}
      </Field>
      <RequestError error={save.error} />
    </AdminSection>
  );
}
