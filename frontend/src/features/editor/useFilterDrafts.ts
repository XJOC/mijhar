import { useState } from 'react';

import type { DashboardView, WorkspaceDatabase } from '../../api/types';
import type { MessageKey } from '../../i18n';
import { databasesRead } from '../dashboards/cardDatabase';
import { authorable } from '../questions/access';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { EMPTY_FILTER, holdDrafts, toDrafts, toFilters, toFiltersUpdate, validateFilterNames, validateRange, validateValuesSource, type FilterDraft } from './filterInput';
import { linkedChild, linkEditor, linkProblem, type LinkAccess, type LinkEditor } from './linkedFilters';
import { readLastDatabase, startingDatabase } from './startingDatabase';
import { usePreview } from './usePreview';
import { useSaveDashboard } from './useSaveDashboard';

/**
 * A new values query starts on the database the board's first card reads, else where a new card would start; for
 * who is not the admin, among those their role uses.
 */
function defaultDatabase(dashboard: DashboardView, admin: boolean, databases: readonly WorkspaceDatabase[]): number | null {
  const first = databasesRead(dashboard.widgets).find((id) => admin || databases.some((database) => database.id === id));
  return first ?? startingDatabase(databases, readLastDatabase());
}

/** No filter is open. */
export const NONE = -1;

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
    /** Marks what is wrong, and returns the first filter that has any of it. */
    check: (drafts: readonly FilterDraft[]) => {
      const found = [validateFilterNames(drafts), validateValuesSource(drafts), validateRange(drafts)] as const;
      setNames(found[0]);
      setSources(found[1]);
      setRanges(found[2]);
      return drafts.findIndex((_, index) => found.some((errors) => errors[index] !== undefined));
    },
  };
}

/**
 * A list of filter drafts as the workbench edits it: which one is open, what the last check found, and the preview
 * of its values. Saving is the owner's: the dashboard has its own request, a question's goes with the question.
 */
export function useFilterList(initial: () => FilterDraft[], onChanged?: (linkChanged: boolean) => void, access?: LinkAccess) {
  const [drafts, setDrafts] = useState<FilterDraft[]>(initial);
  const found = useDraftErrors();
  const [selected, setSelected] = useState(NONE);
  const preview = usePreview();

  function change(next: FilterDraft[]) {
    const linkChanged = drafts[selected]?.dependsOn !== next[selected]?.dependsOn;
    if (linkChanged) preview.reset();
    setDrafts(next);
    // Errors are by position, which a removal shifts; the next save checks again.
    found.clear();
    onChanged?.(linkChanged || drafts.length !== next.length);
  }

  const select = (index: number) => {
    preview.reset();
    setSelected(index);
  };

  function remove(index: number) {
    change(drafts.filter((_, at) => at !== index));
    preview.reset();
    setSelected(NONE);
  }

  function add() {
    change([...drafts, EMPTY_FILTER]);
    preview.reset();
    setSelected(drafts.length);
  }

  /** Goes back to these drafts, with none open and nothing found wrong. */
  function reset(next: FilterDraft[]) {
    setDrafts(next);
    setSelected(NONE);
    preview.reset();
    found.clear();
  }

  /** Before a save: what is wrong is marked, and the first filter that has it opens. */
  function check(): boolean {
    const wrong = found.check(drafts);
    if (wrong !== NONE) {
      select(wrong);
      return false;
    }
    return linkProblem(drafts, access) === undefined;
  }

  return { drafts, setDrafts, selected, preview, errors: found.at(selected), check, change, select, remove, add, reset };
}

/**
 * The dashboard's filters: the list, and what saving and cancelling do to it. `onClosed` runs when a button closes the
 * open filter's settings, and goes with them.
 */
export function useFilterDrafts(dashboard: DashboardView, admin: boolean, onClosed: () => void) {
  const held = (list: FilterDraft[], saved: DashboardView['filters']) => (admin ? list : holdDrafts(list, saved, dashboard.filters_locked));
  const tree = useWorkspaceTree();
  const databases = tree.isSuccess ? tree.data.databases.filter((db) => !db.builder_only && authorable(db)) : [];
  const blocked = !dashboard.can_build || dashboard.lock !== null || dashboard.delete_lock !== null || dashboard.filters_locked;
  const access = { databases, blocked };
  const [saved, setSaved] = useState(false);
  const [focus, setFocus] = useState<LinkEditor['focus']>();
  const update = useSaveDashboard(dashboard.id);
  const list = useFilterList(() => held(toDrafts(dashboard.filters), dashboard.filters), (linkChanged) => {
    setSaved(false);
    // Synchronizing the child's SQL does not resolve a blocked parent removal.
    if (focus !== 'unlink' || linkChanged) setFocus(undefined);
    if (update.isError) update.reset();
  }, access);
  const defaultProjectId = defaultDatabase(dashboard, admin, databases);
  // What the server holds, so "dirty" and "cancel" know what to compare with and return to.
  const [baseline, setBaseline] = useState(list.drafts);
  const { drafts } = list;
  const link = { ...linkEditor(drafts, list.selected, access), focus };

  function select(index: number, reason?: LinkEditor['focus']) {
    setFocus(reason);
    list.select(index);
  }

  /** Without the filter, or at the one tied to it, which has to be untied first. */
  function remove(index: number) {
    const child = linkedChild(drafts, index);
    if (child >= 0) {
      select(child, 'unlink');
      return;
    }
    list.remove(index);
    onClosed();
  }

  function submit() {
    if (update.isPending) return;
    if (link.problem !== undefined) {
      select(link.problem, 'invalid');
      return;
    }
    setFocus(undefined);
    if (!list.check()) return;
    update.mutate(toFiltersUpdate(dashboard, drafts), {
      onSuccess: () => {
        // What was added is saved now, and may be held like the rest.
        const next = held(drafts, toFilters(drafts));
        setSaved(true);
        list.reset(next);
        setBaseline(next);
        onClosed();
      },
    });
  }

  function cancel() {
    setFocus(undefined);
    update.reset();
    list.reset(baseline);
    onClosed();
  }

  const dirty = JSON.stringify(drafts) !== JSON.stringify(baseline);
  const unlinked = baseline.some((item) => item.dependsOn !== undefined) && !drafts.some((item) => item.dependsOn !== undefined);
  return { ...list, saved, dirty, update, defaultProjectId, link, unlinked, writesSql: admin || databases.length > 0, select, remove, submit, cancel };
}
