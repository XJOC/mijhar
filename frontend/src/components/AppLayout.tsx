import { useEffect, useId, useRef, useState } from 'react';
import { Outlet, useLocation, useMatch } from 'react-router';

import type { Me } from '../api/types';
import { Sidebar } from '../features/workspace/Sidebar';
import { TopBar } from '../features/workspace/TopBar';
import { useCurrentProject } from '../features/workspace/useCurrentProject';

interface AppLayoutProps {
  user: Me;
}

/**
 * The top bar over the tree and the page, each scrolling on its own. At 760px
 * and below the page scrolls as one document and the tree becomes a drawer.
 * The drawer remembers the page it was opened on, so following any link
 * closes it without an effect watching the route.
 */
export function AppLayout({ user }: AppLayoutProps) {
  const location = useLocation();
  const current = useCurrentProject();
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const menuOpen = openedOn === location.key;
  const menuId = useId();
  const menuButton = useRef<HTMLButtonElement>(null);
  // The dashboard and the card editor lay out their own columns, edge to edge.
  // Each hook runs on every render; joining them with || would skip some.
  const onDashboard = useMatch('/dashboards/:id');
  const onWidget = useMatch('/admin/widgets/:id');
  const onNewWidget = useMatch('/admin/dashboards/:id/widgets/new');
  const fullBleed = onDashboard !== null || onWidget !== null || onNewWidget !== null;

  function closeMenu() {
    setOpenedOn(null);
    menuButton.current?.focus();
  }

  useEffect(() => {
    if (!menuOpen) {
      return undefined;
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenedOn(null);
        menuButton.current?.focus();
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [menuOpen]);

  return (
    <div className="grid h-dvh grid-cols-[240px_minmax(0,1fr)] grid-rows-[48px_minmax(0,1fr)] max-sheet:grid-cols-[228px_minmax(0,1fr)] max-phone:block max-phone:h-auto">
      <TopBar
        user={user}
        current={current}
        menuId={menuId}
        menuOpen={menuOpen}
        onMenu={() => setOpenedOn(menuOpen ? null : location.key)}
        menuButtonRef={menuButton}
      />
      <Sidebar id={menuId} user={user} current={current} open={menuOpen} onClose={closeMenu} />
      <div
        aria-hidden="true"
        onClick={() => setOpenedOn(null)}
        className={`fixed inset-0 z-15 hidden bg-scrim transition-opacity duration-200 ease-standard max-phone:block ${menuOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      />
      <main className={`min-h-0 min-w-0 ${fullBleed ? 'overflow-hidden max-phone:overflow-visible' : 'overflow-auto px-6 pt-4.5 pb-6 max-phone:overflow-visible max-phone:px-3.5 max-phone:pt-3.5'}`}>
        <Outlet />
      </main>
    </div>
  );
}
