import { useState } from 'react';

import type { DashboardView } from '../../api/types';
import type { MessageKey } from '../../i18n';
import { databasesRead } from '../dashboards/cardDatabase';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { EMPTY_FILTER, holdDrafts, toDrafts, toFilters, toFiltersUpdate, validateFilterNames, validateRange, validateValuesSource, type FilterDraft } from './filterInput';
import { readLastDatabase, startingDatabase } from './startingDatabase';
import { usePreview } from './usePreview';
import { useSaveDashboard } from './useSaveDashboard';

/** A new values query starts on the database the board's first card reads, else where a new card would start. */
function useDefaultDatabase(dashboard: DashboardView): number | null {
  const tree = useWorkspaceTree();
  const first = databasesRead(dashboard.widgets)[0];
  return first ?? startingDatabase(tree.data?.databases ?? [], readLastDatabase());
}

/** The filter list's drafts, which one is open, and what saving, cancelling and previewing do to them. */
export function useFilterDrafts(dashboard: DashboardView, admin: boolean) {
  const held = (list: FilterDraft[], saved: DashboardView['filters']) => (admin ? list : holdDrafts(list, saved, dashboard.filters_locked));
  const [drafts, setDrafts] = useState<FilterDraft[]>(() => held(toDrafts(dashboard.filters), dashboard.filters));
  const [nameErrors, setNameErrors] = useState<(MessageKey | undefined)[]>([]);
  const [sourceErrors, setSourceErrors] = useState<(MessageKey | undefined)[]>([]);
  const [rangeErrors, setRangeErrors] = useState<(MessageKey | undefined)[]>([]);
  const defaultProjectId = useDefaultDatabase(dashboard);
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
          // What was added is saved now, and may be held like the rest.
          const next = held(drafts, toFilters(drafts));
          setSaved(true);
          setDrafts(next);
          setBaseline(next);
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
