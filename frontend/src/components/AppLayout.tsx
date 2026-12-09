import { useState } from 'react';
import { Outlet, useLocation } from 'react-router';

import type { Me } from '../api/types';
import { readColumnHidden, saveColumnHidden } from '../features/workspace/columnPref';
import { ContextColumn } from '../features/workspace/ContextColumn';
import { BrandMark } from '../features/workspace/BrandMark';
import { PageCredit } from '../features/workspace/PageCredit';
import { pageLayout } from '../features/workspace/pageLayout';
import { Rail } from '../features/workspace/Rail';
import { ShellContext, type Shell } from '../features/workspace/shell';
import { TopBar } from '../features/workspace/TopBar';
import { useDrawer } from '../features/workspace/useDrawer';
import { useWorkspaceTree } from '../features/workspace/useWorkspaceTree';
import { Icon } from './icons';
import { t } from '../i18n';

// The grid under the 48px top bar: the 72px rail, then on a work page the
// 240px column (228px at 1240px and below), then the page. A bare page has
// the page alone. At 760px and below the page scrolls as one document.
const GRID = {
  column: 'grid-cols-[72px_240px_minmax(0,1fr)] max-sheet:grid-cols-[72px_228px_minmax(0,1fr)]',
  rail: 'grid-cols-[72px_minmax(0,1fr)]',
  bare: 'grid-cols-[minmax(0,1fr)]',
} as const;

interface AppLayoutProps {
  user: Me;
}

/**
 * The top bar over the rail, the column and the page, each scrolling on its
 * own. The One List Rule (DESIGN.md, Navigation) decides which pages have a
 * column: a work page keeps it, a map page does not.
 */
export function AppLayout({ user }: AppLayoutProps) {
  const location = useLocation();
  const tree = useWorkspaceTree();
  const drawer = useDrawer(location.key);
  const [hidden, setHidden] = useState(readColumnHidden);
  const { section, kind, fullBleed } = pageLayout(location.pathname);
  const columnShown = kind === 'work' && !hidden;
  const shell: Shell = {
    columnShown,
    showColumn: kind === 'work' && hidden ? () => changeHidden(false) : null,
  };

  function changeHidden(next: boolean) {
    setHidden(next);
    saveColumnHidden(next);
  }

  return (
    <div className={`grid h-dvh grid-rows-[48px_minmax(0,1fr)] max-phone:block max-phone:h-auto ${GRID[kind === 'bare' ? 'bare' : columnShown ? 'column' : 'rail']}`}>
      <TopBar user={user} menuId={drawer.id} menuOpen={drawer.open} onMenu={drawer.toggle} menuButtonRef={drawer.button} />
      <div
        id={drawer.id}
        className={`phone:contents max-phone:fixed max-phone:inset-y-0 max-phone:start-0 max-phone:z-20 max-phone:flex max-phone:w-[min(320px,88vw)] max-phone:flex-col max-phone:border-e max-phone:border-seam-strong max-phone:bg-bg max-phone:transition-[translate,visibility] max-phone:duration-240 max-phone:ease-standard ${drawer.open ? 'max-phone:translate-x-0' : 'max-phone:invisible max-phone:translate-x-full rtl:max-phone:translate-x-full ltr:max-phone:-translate-x-full'}`}
      >
        <div className="hidden h-14 shrink-0 items-center justify-between ps-3.5 pe-2 max-phone:flex">
          <BrandMark />
          <button type="button" aria-label={t('workspace.close_menu')} onClick={drawer.close} className="grid size-10 place-items-center rounded-sm text-ink-2 hover:bg-panel-2">
            <Icon name="close" />
          </button>
        </div>
        <Rail user={user} tree={tree.data} current={section} bare={kind === 'bare'} />
        {section !== null && kind !== 'map' && <ContextColumn section={section} tree={tree} onHide={() => changeHidden(true)} hidden={hidden || kind === 'bare'} />}
      </div>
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
    </div>
  );
}
