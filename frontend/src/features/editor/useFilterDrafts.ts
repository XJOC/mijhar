import { useState } from 'react';

import { apiSend } from '../../api/client';
import type { Dashboard, DashboardUpdate, DashboardView } from '../../api/types';
import type { MessageKey } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { WORKSPACE_TREE_KEY, useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { EMPTY_FILTER, toDrafts, toFiltersUpdate, validateFilterNames, validateRange, validateValuesSource, type FilterDraft } from './filterInput';
import { usePreview } from './usePreview';

/** A new values query starts on the project the dashboard belongs to. */
function useDashboardProject(dashboard: DashboardView): number | null {
  const tree = useWorkspaceTree();
  return tree.data?.projects.find((project) => project.folders.some((folder) => folder.id === dashboard.folder_id))?.id ?? null;
}

function useSaveDashboard(id: number) {
  return useAdminMutation(
    (body: DashboardUpdate) => apiSend<Dashboard>('PUT', `/admin/dashboards/${String(id)}`, body),
    [dashboardQueryKey(id), WORKSPACE_TREE_KEY],
  );
}

/** The filter list's drafts, which one is open, and what saving, cancelling and previewing do to them. */
export function useFilterDrafts(dashboard: DashboardView) {
  const [drafts, setDrafts] = useState<FilterDraft[]>(() => toDrafts(dashboard.filters));
  const [nameErrors, setNameErrors] = useState<(MessageKey | undefined)[]>([]);
  const [sourceErrors, setSourceErrors] = useState<(MessageKey | undefined)[]>([]);
  const [rangeErrors, setRangeErrors] = useState<(MessageKey | undefined)[]>([]);
  const defaultProjectId = useDashboardProject(dashboard);
  const [saved, setSaved] = useState(false);
  const [selected, setSelected] = useState(0);
  // What the server holds, so "dirty" and "cancel" know what to compare with and return to.
  const [baseline, setBaseline] = useState(drafts);
  const preview = usePreview();
  const update = useSaveDashboard(dashboard.id);

  function change(next: FilterDraft[]) {
    setDrafts(next);
    // Errors are by position, which a removal shifts; the next save checks again.
    setNameErrors([]);
    setSourceErrors([]);
    setRangeErrors([]);
    setSaved(false);
  }

  function submit() {
    const found = validateFilterNames(drafts);
    const sources = validateValuesSource(drafts);
    setNameErrors(found);
    const ranges = validateRange(drafts);
    setSourceErrors(sources);
    setRangeErrors(ranges);
    if ([...found, ...sources, ...ranges].every((error) => error === undefined)) {
      update.mutate(toFiltersUpdate(dashboard, drafts), {
        onSuccess: () => {
          setSaved(true);
          setBaseline(drafts);
        },
      });
    }
  }

  const select = (index: number) => {
    preview.reset();
    setSelected(index);
  };

  function remove(index: number) {
    change(drafts.filter((_, at) => at !== index));
    preview.reset();
    setSelected(Math.max(0, Math.min(selected, drafts.length - 2)));
  }

  function add() {
    change([...drafts, EMPTY_FILTER]);
    preview.reset();
    setSelected(drafts.length);
  }

  function cancel() {
    setDrafts(baseline);
    setSelected(0);
    preview.reset();
    setNameErrors([]);
    setSourceErrors([]);
    setRangeErrors([]);
  }

  const dirty = JSON.stringify(drafts) !== JSON.stringify(baseline);
  const errors = { name: nameErrors[selected], source: sourceErrors[selected], range: rangeErrors[selected] };
  return { drafts, selected, saved, dirty, update, preview, defaultProjectId, errors, change, submit, select, remove, add, cancel };
}
