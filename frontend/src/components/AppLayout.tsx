import { useEffect, useId, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router';

import type { Me } from '../api/types';
import { Sidebar } from '../features/workspace/Sidebar';
import { t } from '../i18n';

interface AppLayoutProps {
  user: Me;
}

/**
 * Below `md` the sidebar hides behind a menu button and opens over the page.
 * The menu remembers the page it was opened on, so following any link closes
 * it without an effect watching the route.
 */
export function AppLayout({ user }: AppLayoutProps) {
  const location = useLocation();
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const menuOpen = openedOn === location.key;
  const menuId = useId();
  const menuButton = useRef<HTMLButtonElement>(null);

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
    <div className="flex min-h-screen flex-col md:flex-row">
      <header className="flex items-center gap-3 border-b border-border bg-surface-raised px-4 py-2 md:hidden">
        <button
          ref={menuButton}
          type="button"
          aria-expanded={menuOpen}
          aria-controls={menuId}
          onClick={() => setOpenedOn(menuOpen ? null : location.key)}
          className="flex items-center gap-2 rounded border border-border px-3 py-1 text-sm"
        >
          <span aria-hidden="true">☰</span>
          {t('workspace.menu')}
        </button>
        <span className="text-lg font-semibold">{t('app.name')}</span>
      </header>
      {menuOpen && (
        <div aria-hidden="true" onClick={() => setOpenedOn(null)} className="fixed inset-0 z-20 bg-text/40 md:hidden" />
      )}
      <Sidebar id={menuId} user={user} open={menuOpen} />
      <main className="min-w-0 flex-1 p-6">
        <Outlet />
      </main>
    </div>
  );
}
