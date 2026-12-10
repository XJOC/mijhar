// What stands in the list's place: loading, failed, nothing typed yet, and nothing found.
import type { ReactNode } from 'react';

import { Button } from '../../components/Button';
import { SkeletonBar } from '../../components/Skeleton';
import { plural, t, type MessageKey } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import type { Counts } from './matches';
import type { FindTab } from './rows';

const BAR_WIDTHS = ['w-3/5', 'w-1/2', 'w-7/10', 'w-2/5', 'w-11/20'] as const;

export function LoadingRows() {
  return (
    <div role="status" aria-label={t('find.loading')} aria-busy="true" className="py-1">
      {BAR_WIDTHS.map((width) => (
        <div key={width} className="flex h-10 items-center gap-2.5 px-4">
          <SkeletonBar className="size-4 shrink-0" />
          <SkeletonBar className={width} />
        </div>
      ))}
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <div className="px-4 pt-4.5 pb-2 text-control text-ink-2 text-pretty">{children}</div>;
}

export function Failed({ message, onRetry, retrying }: { message: MessageKey; onRetry: () => void; retrying: boolean }) {
  return (
    <Note>
      <p role="alert">{t(message)}</p>
      <Button className="mt-3" disabled={retrying} onMouseDown={(event) => event.preventDefault()} onClick={onRetry}>
        {t('action.retry')}
      </Button>
    </Note>
  );
}

/** Before anything was typed, for a person who has opened nothing yet. */
export function FirstTime({ tables }: { tables: boolean }) {
  return (
    <Note>
      <p>{t(tables ? 'find.first' : 'find.first_no_tables')}</p>
      <p className="mt-1 text-label text-muted">{t('find.first_hint')}</p>
    </Note>
  );
}

const TYPE_WORD: Record<Exclude<FindTab, 'all'>, MessageKey> = {
  dashboard: 'find.none_type_dashboard',
  question: 'find.none_type_question',
  card: 'find.none_type_card',
  table: 'find.none_type_table',
  folder: 'find.none_type_folder',
};

function sentence(query: string, tab: FindTab, elsewhere: boolean, viewer: boolean): string {
  if (tab === 'all' || !elsewhere) {
    return t(viewer ? 'find.none_viewer' : 'find.none').replace('{query}', query);
  }
  return t(viewer ? 'find.none_of_viewer' : 'find.none_of')
    .replace('{type}', t(TYPE_WORD[tab]))
    .replace('{query}', query);
}

interface NoResultsProps {
  query: string;
  tab: FindTab;
  counts: Counts;
  viewer: boolean;
  onShowAll: () => void;
}

export function NoResults({ query, tab, counts, viewer, onShowAll }: NoResultsProps) {
  const elsewhere = tab !== 'all' && counts.all > 0;
  return (
    <Note>
      <p className="break-words">{sentence(query, tab, elsewhere, viewer)}</p>
      <p className="mt-1 text-label text-muted">{t('find.none_hint')}</p>
      {elsewhere && (
        <Button className="mt-3" onMouseDown={(event) => event.preventDefault()} onClick={onShowAll}>
          {plural('find.show_all', counts.all, formatNumber(counts.all))}
        </Button>
      )}
    </Note>
  );
}
