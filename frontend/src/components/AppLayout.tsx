import { useState } from 'react';
import { Outlet, useLocation } from 'react-router';

import type { Me } from '../api/types';
import { useFullBoard, useFullBoardExits } from '../features/dashboards/fullBoard';
import { useBoardLayout } from '../features/dashboards/useBoardLayout';
import { readColumnHidden, saveColumnHidden } from '../features/workspace/columnPref';
import { Drawer } from '../features/workspace/Drawer';
import { PageCredit } from '../features/workspace/PageCredit';
import { joinsSheet, pageLayout } from '../features/workspace/pageLayout';
import { ShellContext, type Shell } from '../features/workspace/shell';
import { Sidebar } from '../features/workspace/Sidebar';
import { TopBar } from '../features/workspace/TopBar';
import { useDrawer } from '../features/workspace/useDrawer';
import { useWorkspaceTree } from '../features/workspace/useWorkspaceTree';
import { ToastHost } from './ToastHost';

// The grid under the 56px top bar: the 240px sidebar (228px at 1240px and
// below), then the page. A bare page has the page alone. At 760px and below
// the page scrolls as one document.
const GRID = {
  sidebar: 'grid-cols-[240px_minmax(0,1fr)] max-sheet:grid-cols-[228px_minmax(0,1fr)]',
  bare: 'grid-cols-[minmax(0,1fr)]',
} as const;

const PADDED = 'overflow-auto bg-page px-6 pt-4.5 pb-6 max-phone:overflow-visible max-phone:px-3.5 max-phone:pt-3.5';
// The sheet fills a phone's screen under the 52px top bar, however short the page is.
const SHEET = 'on-sheet phone:rounded-ss-sheet max-phone:min-h-[calc(100dvh-52px)]';

/**
 * The top bar over the sidebar and the page, each scrolling on its own. The
 * person may hide the sidebar; the phone drawer always holds it.
 */
export function AppLayout({ user }: { user: Me }) {
  const location = useLocation();
  const tree = useWorkspaceTree();
  const drawer = useDrawer(location.key);
  const [hidden, setHidden] = useState(readColumnHidden);
  const { bare, fullBleed } = pageLayout(location.pathname);
  const joined = useBoardLayout() === 'seamed' && joinsSheet(location.pathname);
  // A board that fills the screen is the page alone.
  const full = useFullBoard(location.pathname);
  useFullBoardExits(location.pathname);
  const shown = !bare && !hidden && !full;

  function changeHidden(next: boolean) {
    setHidden(next);
    saveColumnHidden(next);
  }
  const shell: Shell = { columnShown: shown, showColumn: !bare && hidden && !full ? () => changeHidden(false) : null };

  return (
    <div className={`grid h-dvh ${full ? 'grid-rows-[minmax(0,1fr)]' : 'grid-rows-[var(--spacing-topbar)_minmax(0,1fr)]'} max-phone:block max-phone:h-auto ${shown ? GRID.sidebar : GRID.bare}`}>
      {!full && (
        <TopBar user={user} menuId={drawer.id} menuOpen={drawer.open} onMenu={drawer.toggle} menuButtonRef={drawer.button} />
      )}
      {!full && (
        <>
          <Drawer id={drawer.id} open={drawer.open} onClose={drawer.close}>
            <Sidebar user={user} tree={tree} onHide={() => changeHidden(true)} hidden={hidden || bare} />
          </Drawer>
          <div
            aria-hidden="true"
            onClick={drawer.dismiss}
            className={`fixed inset-0 z-15 hidden bg-scrim transition-opacity duration-200 ease-standard max-phone:block ${drawer.open ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
          />
        </>
      )}
      <ShellContext value={shell}>
        {/* Labels only a screen reader hears are placed absolutely. Unless the page is their frame, they stretch the document
            past the window and a jump to a field scrolls the top bar away. */}
        <main className={`relative min-h-0 min-w-0 ${fullBleed ? 'overflow-hidden max-phone:overflow-visible' : `${PADDED} ${joined ? SHEET : ''}`}`}>
          <Outlet />
          {!fullBleed && !full && <PageCredit className="mt-6" />}
        </main>
      </ShellContext>
      <ToastHost />
    </div>
  );
}
