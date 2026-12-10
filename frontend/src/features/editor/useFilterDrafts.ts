import { useState } from 'react';

import type { DashboardView } from '../../api/types';
import type { MessageKey } from '../../i18n';
import { databasesRead } from '../dashboards/cardDatabase';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { EMPTY_FILTER, holdDrafts, toDrafts, toFilters, toFiltersUpdate, validateFilterNames, validateRange, validateValuesSource, type FilterDraft } from './filterInput';
import { readLastDatabase, startingDatabase } from './startingDatabase';
import { usePreview } from './usePreview';
import { useSaveDashboard } from './useSaveDashboard';

/**
 * A new values query starts on the database the board's first card reads, else where a new card would start; for
 * who is not the admin, among those their role uses.
 */
function useDefaultDatabase(dashboard: DashboardView, admin: boolean): number | null {
  const databases = useWorkspaceTree().data?.databases ?? [];
  const first = databasesRead(dashboard.widgets).find((id) => admin || databases.some((database) => database.id === id));
  return first ?? startingDatabase(databases, readLastDatabase());
}

type Errors = (MessageKey | undefined)[];

/** What the last attempt to save found wrong, by each filter's place in the list. */
function useDraftErrors() {
  const [names, setNames] = useState<Errors>([]);
  const [sources, setSources] = useState<Errors>([]);
  const [ranges, setRanges] = useState<Errors>([]);
  return {
    at: (index: number) => ({ name: names[index], source: sources[index], range: ranges[index] }),
    clear: () => {
      setNames([]);
      setSources([]);
      setRanges([]);
    },
    /** True when nothing is wrong. */
    check: (drafts: readonly FilterDraft[]) => {
      const found = [validateFilterNames(drafts), validateValuesSource(drafts), validateRange(drafts)] as const;
      setNames(found[0]);
      setSources(found[1]);
      setRanges(found[2]);
      return found.flat().every((error) => error === undefined);
    },
  };
}

/** The filter list's drafts, which one is open, and what saving, cancelling and previewing do to them. */
export function useFilterDrafts(dashboard: DashboardView, admin: boolean) {
  const held = (list: FilterDraft[], saved: DashboardView['filters']) => (admin ? list : holdDrafts(list, saved, dashboard.filters_locked));
  const [drafts, setDrafts] = useState<FilterDraft[]>(() => held(toDrafts(dashboard.filters), dashboard.filters));
  const found = useDraftErrors();
  const defaultProjectId = useDefaultDatabase(dashboard, admin);
  const [saved, setSaved] = useState(false);
  const [selected, setSelected] = useState(0);
  // What the server holds, so "dirty" and "cancel" know what to compare with and return to.
  const [baseline, setBaseline] = useState(drafts);
  const preview = usePreview();
  const update = useSaveDashboard(dashboard.id);

  function change(next: FilterDraft[]) {
    setDrafts(next);
    // Errors are by position, which a removal shifts; the next save checks again.
    found.clear();
    setSaved(false);
  }

  function submit() {
    if (found.check(drafts)) {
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
    found.clear();
  }

  const dirty = JSON.stringify(drafts) !== JSON.stringify(baseline);
  const errors = found.at(selected);
  return { drafts, selected, saved, dirty, update, preview, defaultProjectId, errors, change, submit, select, remove, add, cancel };
}
