import type { ReactNode } from 'react';

import type { Cell, QueryResult } from '../../../api/types';
import { CellText, DataTable } from '../../../components/DataTable';
import { SkeletonBar } from '../../../components/Skeleton';
import { t } from '../../../i18n';
import { formatRunTime } from '../runTime';
import { rowsFooter } from '../rowsText';

// The panel scrolls inside itself: up to 560px, never under 300, and less on a short screen.
const TABLE_HEIGHT = 'h-[min(560px,calc(100dvh-21rem))] min-h-75 max-phone:h-[calc(100dvh-20rem)] max-phone:min-h-80';
const SKELETON_ROWS = 10;
const SKELETON_COLUMNS = ['w-3/5', 'w-11/12', 'w-2/3', 'w-3/5', 'w-5/6', 'w-1/2'] as const;

/** The panel's frame: a 6px seam-bordered box holding the table or a state, then the footer. */
export function PanelFrame({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-md border border-seam bg-panel">
      {children}
      {footer !== undefined && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-seam px-3.5 py-2 text-label text-muted">
          {footer}
        </div>
      )}
    </div>
  );
}

/** Ten placeholder rows while the one request is out; the footer says what is happening. */
export function RowsLoading() {
  return (
    <PanelFrame footer={<span>{t('rows.loading')}</span>}>
      <div role="status" aria-label={t('rows.loading')} aria-busy="true" className={`flex flex-col ${TABLE_HEIGHT}`}>
        {Array.from({ length: SKELETON_ROWS }, (_, row) => (
          <div key={row} className="flex h-11 shrink-0 items-center gap-6 border-b border-grid px-3.5">
            {SKELETON_COLUMNS.map((width, column) => (
              <SkeletonBar key={column} className={width} />
            ))}
          </div>
        ))}
      </div>
    </PanelFrame>
  );
}

interface RowsTableProps {
  result: QueryResult;
  /** The clicked column stays, in muted ink, because the CSV carries it. */
  clicked: string;
  /** When the rows were read, in epoch milliseconds. */
  readAt: number;
}

/** The rows as the explorer draws them, without sorting: the order is the rows source's own. */
export function RowsTable({ result, clicked, readAt }: RowsTableProps) {
  function renderCell(column: string, cell: Cell, raw: boolean) {
    const text = <CellText cell={cell} raw={raw} />;
    return column === clicked ? <span className="text-muted">{text}</span> : text;
  }
  return (
    <PanelFrame
      footer={
        <>
          <span>{rowsFooter(result.rows.length, result.truncated)}</span>
          <span>
            {t('rows.read_at')}{' '}
            <time dateTime={new Date(readAt).toISOString()} dir="ltr" className="font-mono text-mono-small text-ink-2">
              {formatRunTime(readAt)}
            </time>
          </span>
        </>
      }
    >
      <div role="region" aria-label={t('rows.region')} className={`flex flex-col ${TABLE_HEIGHT}`}>
        <DataTable result={result} renderCell={renderCell} variant="card" footer={false} />
      </div>
    </PanelFrame>
  );
}
