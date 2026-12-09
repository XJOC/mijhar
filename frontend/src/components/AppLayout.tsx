import { useState } from 'react';
import { Outlet, useLocation } from 'react-router';

import type { Me } from '../api/types';
import { readColumnHidden, saveColumnHidden } from '../features/workspace/columnPref';
import { ContextColumn } from '../features/workspace/ContextColumn';
import { Drawer } from '../features/workspace/Drawer';
import { PageCredit } from '../features/workspace/PageCredit';
import { pageLayout } from '../features/workspace/pageLayout';
import { Rail } from '../features/workspace/Rail';
import { ShellContext, type Shell } from '../features/workspace/shell';
import { TopBar } from '../features/workspace/TopBar';
import { useDrawer } from '../features/workspace/useDrawer';
import { useWorkspaceTree } from '../features/workspace/useWorkspaceTree';
import { ToastHost } from './ToastHost';

// The grid under the 48px top bar: the 72px rail, then on a work page the
// 240px column (228px at 1240px and below), then the page. A bare page has
// the page alone. At 760px and below the page scrolls as one document.
const GRID = {
  column: 'grid-cols-[72px_240px_minmax(0,1fr)] max-sheet:grid-cols-[72px_228px_minmax(0,1fr)]',
  rail: 'grid-cols-[72px_minmax(0,1fr)]',
  bare: 'grid-cols-[minmax(0,1fr)]',
} as const;

/**
 * The top bar over the rail, the column and the page, each scrolling on its
 * own. The One List Rule (DESIGN.md, Navigation) decides which pages have a
 * column: a work page keeps it, a map page does not.
 */
export function AppLayout({ user }: { user: Me }) {
  const location = useLocation();
  const tree = useWorkspaceTree();
  const drawer = useDrawer(location.key);
  const [hidden, setHidden] = useState(readColumnHidden);
  const { section, kind, fullBleed } = pageLayout(location.pathname);
  // The section whose column the page has, if any; the phone drawer shows it even when the person hid it.
  const columnOf = kind === 'map' ? null : section;
  const columnShown = kind === 'work' && !hidden;
  const grid = kind === 'bare' ? GRID.bare : columnShown ? GRID.column : GRID.rail;

  function changeHidden(next: boolean) {
    setHidden(next);
    saveColumnHidden(next);
  }
  const shell: Shell = { columnShown, showColumn: kind === 'work' && hidden ? () => changeHidden(false) : null };

  return (
    <div className={`grid h-dvh grid-rows-[48px_minmax(0,1fr)] max-phone:block max-phone:h-auto ${grid}`}>
      <TopBar user={user} menuId={drawer.id} menuOpen={drawer.open} onMenu={drawer.toggle} menuButtonRef={drawer.button} />
      <Drawer id={drawer.id} open={drawer.open} tall={columnOf !== null} onClose={drawer.close}>
        <Rail user={user} tree={tree.data} current={section} bare={kind === 'bare'} />
        {columnOf !== null && <ContextColumn section={columnOf} tree={tree} onHide={() => changeHidden(true)} hidden={hidden || kind === 'bare'} />}
      </Drawer>
      <div
        aria-hidden="true"
        onClick={drawer.dismiss}
        className={`fixed inset-0 z-15 hidden bg-scrim transition-opacity duration-200 ease-standard max-phone:block ${drawer.open ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      />
      <ShellContext value={shell}>
        <main className={`min-h-0 min-w-0 ${fullBleed ? 'overflow-hidden max-phone:overflow-visible' : 'overflow-auto px-6 pt-4.5 pb-6 max-phone:overflow-visible max-phone:px-3.5 max-phone:pt-3.5'}`}>
          <Outlet />
          {!fullBleed && <PageCredit className="mt-6" />}
        </main>
      </ShellContext>
      <ToastHost />
    </div>
  );
}
