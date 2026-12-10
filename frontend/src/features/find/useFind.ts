// The search's state while it is open: what was typed, the type tab, the
// selected row and the opened dashboards; and what they list.
import { useMemo, useState } from 'react';
import { useLocation } from 'react-router';

import { useRecent } from '../browse/useFavorite';
import { routePlace } from '../workspace/currentProject';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { findMatches } from './matches';
import { recentRows } from './recent';
import { FIND_TABS, listRows, nextTab, type FindTab, type Row } from './rows';
import { useSearchIndex } from './useSearchIndex';

const NO_ROWS: Row[] = [];

/** The matches of the query on the index, once it is here; worked out again only when one of the two changes. */
function useMatches(query: string) {
  const index = useSearchIndex();
  const { pathname, search } = useLocation();
  const matches = useMemo(() => {
    const place = routePlace(pathname, search);
    const here = { dashboardId: place.dashboardId, folderId: place.folderId, databaseId: place.projectId };
    return index.data === undefined ? undefined : findMatches(index.data, query, here);
  }, [index.data, query, pathname, search]);
  return { index, matches };
}

/** "آخر ما فتحته", which does not wait for the index. */
function useRecentRows() {
  const recent = useRecent();
  const tree = useWorkspaceTree();
  const rows = recent.data !== undefined && tree.data !== undefined ? recentRows(recent.data, tree.data) : undefined;
  return { recent, tree, rows };
}

export function useFind() {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<FindTab>('all');
  const [picked, setPicked] = useState(0);
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  const { index, matches } = useMatches(query);
  const opened = useRecentRows();
  const typing = query.trim() !== '';
  const listing = useMemo(() => (matches === undefined ? undefined : listRows(matches, tab, expanded)), [matches, tab, expanded]);
  const rows = (typing ? listing?.rows : opened.rows) ?? NO_ROWS;
  const active = Math.min(picked, rows.length - 1);
  // The tables tab is not there for a person who may browse no database.
  const tabs = FIND_TABS.filter((one) => one !== 'table' || (index.data?.databases.length ?? 0) > 0);

  const openTab = (next: FindTab) => {
    setTab(next);
    setPicked(0);
  };
  return {
    query,
    typing,
    tab,
    tabs,
    index,
    matches,
    listing,
    opened,
    rows,
    activeRow: rows[active],
    type: (value: string) => {
      setQuery(value);
      setPicked(0);
    },
    openTab,
    stepTab: (step: 1 | -1) => matches !== undefined && openTab(nextTab(tabs, matches.counts, tab, step)),
    step: (by: 1 | -1) => rows.length > 0 && setPicked((active + by + rows.length) % rows.length),
    select: (row: Row) => setPicked(rows.findIndex((one) => one.key === row.key)),
    expand: (dashboardId: number) => setExpanded((open) => new Set(open).add(dashboardId)),
  };
}

export type Find = ReturnType<typeof useFind>;
