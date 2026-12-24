import type { ReactNode } from 'react';

import type { Layout } from '../../api/types';
import type { Theme } from '../../components/theme';
import { t } from '../../i18n';
import { IdentityBrand } from '../identity/BrandLockup';
import { ShareIcon } from './shareIcons';
import { usePublicTheme } from './usePublicTheme';

/** A bare bar: the brand, and one tag saying the page only reads. No tree, search, project switcher or account. */
function PublicBar({ theme }: { theme: Theme }) {
  return (
    <header className="sticky top-0 z-20 flex h-topbar items-center justify-between gap-3 border-b border-seam bg-bg px-6 max-phone:h-13 max-phone:px-3.5">
      <span className="flex min-w-0 items-center text-title font-semibold text-ink">
        <IdentityBrand size="bar" theme={theme} />
      </span>
      <span className="inline-flex h-5.5 shrink-0 items-center gap-1.5 rounded-xs border border-seam-strong px-2 text-label-small text-ink-2">
        <ShareIcon name="eye" size={14} />
        {t('public.read_only')}
      </span>
    </header>
  );
}

/** The page every public screen sits in, in the visitor's system theme. `layout` is the board's, once it is known: joined cells stand on one sheet. */
export function PublicShell({ layout, children }: { layout?: Layout | undefined; children: ReactNode }) {
  const theme = usePublicTheme();
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-ink">
      <PublicBar theme={theme} />
      <main
        key={theme}
        className={`${layout === 'seamed' ? 'on-sheet phone:rounded-t-sheet' : ''} mx-auto flex w-full max-w-[1600px] flex-1 flex-col bg-page [--page-x:24px] px-(--page-x) pt-4.5 pb-6 max-phone:[--page-x:14px] max-phone:pt-3.5`}
      >
        {children}
        <p className="mt-auto pt-3.5 text-end text-label text-muted">{t('workspace.credit')}</p>
      </main>
    </div>
  );
}
