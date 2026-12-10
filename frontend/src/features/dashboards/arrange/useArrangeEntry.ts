import { useEffect, useState } from 'react';
import { useLocation, useMatch, useNavigate } from 'react-router';

// How long "saved" stays in the title row after the mode closes.
const SAVED_MS = 4000;

/** The history state of a mode entered from its board, which leaving it can simply go back to. */
const FROM_BOARD = { fromBoard: true } as const;

/**
 * Whether the dashboard is in arrange mode, which is its own address, so Back leaves it. The page under it, with
 * its cards, stays as it was.
 */
export function useArrangeEntry(dashboardId: number, allowed: boolean) {
  const here = useMatch('/dashboards/:id/arrange') !== null;
  const location = useLocation();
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
  const misplaced = here && !allowed;
  useEffect(() => {
    if (misplaced) {
      void navigate({ pathname: `/dashboards/${String(dashboardId)}`, search: location.search }, { replace: true });
    }
  }, [misplaced, dashboardId, location.search, navigate]);
  return {
    arranging: here && allowed,
    saved,
    enter: () => {
      setSaved(false);
      void navigate({ ...board, pathname: `${board.pathname}/arrange` }, { state: FROM_BOARD, preventScrollReset: true });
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
