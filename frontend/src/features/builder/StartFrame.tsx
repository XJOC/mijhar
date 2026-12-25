import type { ReactNode } from 'react';

import type { Layout } from '../../api/types';
import { SkeletonBar } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useBoardLayout } from '../dashboards/useBoardLayout';

// Joined, the list is hairlines on the one sheet, a little wider than the title so that its signs stand under it.
// Spaced, it is a card on the ground.
const LIST: Record<Layout, string> = {
  seamed: '-mx-3 border-y border-seam *:px-3',
  spaced: 'overflow-clip rounded-sheet bg-panel *:px-5 max-phone:*:px-3.5',
};

/** What a question can start from, a line each. */
export function useStartList(): string {
  return `grid divide-y divide-seam ${LIST[useBoardLayout()]}`;
}

/** The start page's one column: what it asks, the way back at the end of that line, and the answers under it. */
export function StartFrame({ head, children }: { head: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-240 px-6 pt-10 pb-15 max-phone:px-3.5 max-phone:pt-4">
      <div className="mb-4 flex items-start justify-between gap-x-4">
        <h1 className="page-title min-w-0 text-balance">{t('shelf.start_title')}</h1>
        {/* The way back is words with room to press around them, and the words are what line up with the list. */}
        <div className="-me-2.75 shrink-0">{head}</div>
      </div>
      {children}
    </div>
  );
}

/** Over the list: the search, and at its end the database it looks in. Null where there is only one. */
export function StartLine({ database, children }: { database: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start gap-x-4 gap-y-2 empty:hidden max-phone:*:w-full">
      {children && <div className="min-w-0 flex-[1_1_18rem]">{children}</div>}
      {database}
    </div>
  );
}

/** The search while there is nothing to search yet. */
export function SearchLoading() {
  return <div className="h-field rounded-md bg-skel opacity-60" />;
}

/** The tables while they are read. */
export function TablesLoading() {
  const list = useStartList();
  return (
    <div role="status" aria-busy="true" aria-label={t('builder.loading_schema')} className={list}>
      {['w-24', 'w-20', 'w-28', 'w-16'].map((width) => (
        <div key={width} className="flex min-h-15 items-center gap-x-10">
          <SkeletonBar className={width} />
          <SkeletonBar className="w-2/5" />
        </div>
      ))}
    </div>
  );
}
