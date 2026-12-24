import type { ReactNode } from 'react';

import { t } from '../../i18n';
import { formatNumber } from './charts/format';
import { formatRunTime } from './runTime';
import type { ValueList } from './valueList';
import { countPhrase } from './ValueRows';

interface ValueFooterProps {
  list: ValueList;
  /** The options a search matched; null while no search is typed. */
  matches: number | null;
  /** When the browser fetched the list; null for a preview, which has no fetch time to show. */
  fetchedAt: number | null;
  /** Cancel and apply, for a multiple choice. */
  children?: ReactNode;
}

/** The list's size and when it was fetched (the browser's clock), then the panel's own buttons. */
export function ValueFooter({ list, matches, fetchedAt, children }: ValueFooterProps) {
  return (
    <div className="flex min-h-12 shrink-0 items-center gap-2 border-t border-seam py-2 ps-3 pe-2 text-label text-muted max-phone:flex-wrap max-phone:px-3.5 max-phone:py-2.5">
      <span role="status" className="min-w-0 flex-1 text-pretty max-phone:basis-full">
        {matches !== null && `${t('valuelist.footer_found').replace('{found}', formatNumber(matches))} `}
        {countPhrase(list.options.length, list.truncated)}
        {fetchedAt !== null && (
          <>
            {t('list.comma')}{' '}
            {t('valuelist.fetched')}{' '}
            <time dateTime={new Date(fetchedAt).toISOString()} dir="ltr" className="font-figure text-figure-small">
              {formatRunTime(fetchedAt)}
            </time>
          </>
        )}
      </span>
      {children}
    </div>
  );
}
