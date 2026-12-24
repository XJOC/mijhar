import type { ReactNode } from 'react';

import { Button, buttonClass } from '../../components/Button';
import { Icon } from '../../components/icons';
import { SkeletonBar } from '../../components/Skeleton';
import { t } from '../../i18n';
import { boardClass, cellFrame, cellRoom } from '../dashboards/grid';
import { ShareIcon } from './shareIcons';

const CELLS = ['col-span-1 max-phone:col-span-2', 'col-span-1 max-phone:col-span-2', 'col-span-1 max-phone:col-span-2', 'col-span-1 max-phone:col-span-2', 'col-span-4 max-phone:col-span-2'] as const;

/** The page while it loads: the title, three chips, three tabs and the board's cells, in the places the data will take. */
export function PublicSkeleton() {
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true">
      <SkeletonBar className="mt-2 h-tool w-60 max-w-full" />
      <SkeletonBar className="mt-2.5 w-96 max-w-full" />
      <div className="mt-4.5 mb-3.5 flex flex-wrap gap-2">
        {[0, 1, 2].map((key) => (
          <SkeletonBar key={key} className="h-option w-32" />
        ))}
      </div>
      <div className="flex h-10 items-center gap-5.5 border-b border-seam">
        {['w-20', 'w-14', 'w-16'].map((width) => (
          <SkeletonBar key={width} className={width} />
        ))}
      </div>
      {/* The shape comes with the data; cards of their own need no sheet under them. */}
      <div className={`mt-3.5 ${boardClass('spaced')}`}>
        {CELLS.map((span, index) => (
          <div key={index} className={`flex flex-col gap-3 bg-panel ${cellRoom('spaced')} ${cellFrame('spaced')} ${span}`}>
            <SkeletonBar className="w-2/5" />
            <SkeletonBar className="h-full min-h-0 flex-1" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** A card-sized panel in the middle of the page: a glyph, a sentence of why, and a way out. */
function Notice({ glyph, title, children, actions }: { glyph: ReactNode; title: string; children: string; actions: ReactNode }) {
  return (
    <div className="flex justify-center py-16 max-phone:py-8">
      <div role="alert" className="flex w-110 max-w-full flex-col items-start gap-3 rounded-sheet bg-panel p-6">
        {glyph}
        <h1 className="text-headline font-semibold">{title}</h1>
        <p className="text-control text-ink-2 text-pretty">{children}</p>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </div>
    </div>
  );
}

/** The server could not open the page: something that can pass, so there is a retry. */
export function PublicError({ onRetry }: { onRetry: () => void }) {
  return (
    <Notice glyph={<Icon name="warn" size={28} className="text-down" />} title={t('public.error_title')} actions={<Button onClick={onRetry}>{t('action.retry')}</Button>}>
      {t('public.error_text')}
    </Notice>
  );
}

/**
 * One page for a revoked link, a link that never existed and a deleted
 * dashboard, so it reveals nothing. It has no retry, because nothing changes
 * by trying again.
 */
export function DeadLink() {
  return (
    <Notice
      glyph={<ShareIcon name="linkOff" size={28} className="text-muted" />}
      title={t('public.dead_title')}
      actions={
        // A full page load, so the signed-in app starts with its own saved theme.
        <a href="/login" className={`${buttonClass()} no-underline`}>
          {t('public.dead_login')}
        </a>
      }
    >
      {t('public.dead_text')}
    </Notice>
  );
}
