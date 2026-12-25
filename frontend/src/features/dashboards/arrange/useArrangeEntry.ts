import { useEffect, useState } from 'react';
import { useLocation, useMatch, useNavigate } from 'react-router';

import type { Tab } from '../../../api/types';
import { withOpenTab } from '../tabs';

// How long "saved" stays in the title row after the mode closes.
const SAVED_MS = 4000;

export type ArrangeTarget = 'board' | 'map';

// Keep a separate history entry for Back, without putting editing mode in shared board links.
const INLINE = 'arrange-on-board';

/** The same two ways in from another page, which leaving the mode comes back to. */
export function arrangeLink(dashboardId: number, tab: Pick<Tab, 'id'> | null, phone: boolean) {
  const board = { pathname: `/dashboards/${String(dashboardId)}`, search: tab === null ? '' : withOpenTab(new URLSearchParams(), tab).toString() };
  return phone ? { to: { ...board, pathname: `${board.pathname}/arrange` }, state: { fromBoard: true } } : { to: board, state: INLINE };
}

export function useArrangeEntry(dashboardId: number, allowed: boolean) {
  const here = useMatch('/dashboards/:id/arrange') !== null;
  const location = useLocation();
  const inline = !here && location.state === INLINE;
  const editing = here || inline;
  const navigate = useNavigate();
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!saved) {
      return undefined;
    }
    const timer = window.setTimeout(() => setSaved(false), SAVED_MS);
    return () => window.clearTimeout(timer);
  }, [saved]);
  const board = { pathname: `/dashboards/${String(dashboardId)}`, search: location.search };
  // Anyone else who opens the address gets the board itself, with its sidebar.
  const misplaced = editing && !allowed;
  useEffect(() => {
    if (misplaced) {
      void navigate({ pathname: `/dashboards/${String(dashboardId)}`, search: location.search }, { replace: true });
    }
  }, [misplaced, dashboardId, location.search, navigate]);
  return {
    arranging: editing && allowed,
    inline,
    saved,
    enter: (target: ArrangeTarget) => {
      setSaved(false);
      if (target === 'board') {
        void navigate({ ...board, hash: location.hash }, { state: INLINE, preventScrollReset: true });
      } else {
        void navigate({ ...board, pathname: `${board.pathname}/arrange` }, { state: { fromBoard: true }, preventScrollReset: true });
      }
    },
    leave: (wasSaved: boolean) => {
      setSaved(wasSaved);
      // An address opened on its own has no board behind it.
      if (location.state !== null) {
        void navigate(-1);
      } else {
        void navigate(board, { replace: true });
      }
    },
  };
}
