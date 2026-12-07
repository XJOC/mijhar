import { useState } from 'react';

import { apiSend } from '../../api/client';
import type { Dashboard, DashboardUpdate, DashboardView } from '../../api/types';
import { Button } from '../../components/Button';
import { Form } from '../../components/form';
import { t, type MessageKey } from '../../i18n';
import { AdminSection } from '../admin/AdminPage';
import { useAdminMutation } from '../admin/adminQueries';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { EMPTY_FILTER, toDrafts, toFiltersUpdate, validateFilterNames, type FilterDraft } from './filterInput';
import { FilterRow } from './FilterRow';

/** The dashboard's filters, edited as one list and saved with one PUT. */
export function FiltersSection({ dashboard }: { dashboard: DashboardView }) {
  const [drafts, setDrafts] = useState<FilterDraft[]>(() => toDrafts(dashboard.filters));
  const [nameErrors, setNameErrors] = useState<(MessageKey | undefined)[]>([]);
  const [saved, setSaved] = useState(false);
  const update = useAdminMutation(
    (body: DashboardUpdate) => apiSend<Dashboard>('PUT', `/admin/dashboards/${String(dashboard.id)}`, body),
    [dashboardQueryKey(dashboard.id), WORKSPACE_TREE_KEY],
  );

  function change(next: FilterDraft[]) {
    setDrafts(next);
    // Errors are by position, which a removal shifts; the next save checks again.
    setNameErrors([]);
    setSaved(false);
  }

  function submit() {
    const found = validateFilterNames(drafts);
    setNameErrors(found);
    if (found.every((error) => error === undefined)) {
      update.mutate(toFiltersUpdate(dashboard, drafts), { onSuccess: () => setSaved(true) });
    }
  }

  const add = (
    <Button onClick={() => change([...drafts, EMPTY_FILTER])}>{t('filters.add')}</Button>
  );
  return (
    <AdminSection title={t('filters.title')}>
      <p className="text-sm text-text-muted">{t('filters.intro')}</p>
      <Form onSubmit={submit} submitLabel={t('filters.save')} pending={update.isPending} error={update.error} actions={add}>
        {drafts.length === 0 ? (
          <p className="text-sm text-text-muted">{t('filters.empty')}</p>
        ) : (
          <ol className="flex flex-col divide-y divide-border">
            {drafts.map((draft, index) => (
              <FilterRow
                // Drafts have no id until saved; every input is controlled, so index keys stay right after a removal.
                key={index}
                draft={draft}
                nameError={nameErrors[index]}
                onChange={(next) => change(drafts.map((item, at) => (at === index ? next : item)))}
                onRemove={() => change(drafts.filter((_, at) => at !== index))}
              />
            ))}
          </ol>
        )}
      </Form>
      {saved && (
        <p role="status" className="text-sm text-positive">
          {t('filters.saved')}
        </p>
      )}
    </AdminSection>
  );
}
