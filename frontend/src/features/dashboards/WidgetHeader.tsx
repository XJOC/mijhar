import type { UseQueryResult } from '@tanstack/react-query';

import type { QueryResult } from '../../api/types';
import { Button } from '../../components/Button';
import { t } from '../../i18n';
import { formatRunTime } from './runTime';

interface WidgetHeaderProps {
  title: string;
  headingId: string;
  run: UseQueryResult<QueryResult>;
  onExport: () => void;
  exporting: boolean;
}

/** The title, then how fresh and how complete the result is, and the buttons that run and export it. */
export function WidgetHeader({ title, headingId, run, onExport, exporting }: WidgetHeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 id={headingId} className="font-semibold">
        {title}
      </h2>
      <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
        {run.data?.truncated === true && (
          <span title={t('table.truncated')} className="rounded border border-negative px-1 text-negative">
            {t('widget.truncated')}
          </span>
        )}
        {run.isSuccess && (
          <span>
            {t('widget.last_run')}{' '}
            <time dateTime={new Date(run.dataUpdatedAt).toISOString()} dir="ltr" className="tabular-nums">
              {formatRunTime(run.dataUpdatedAt)}
            </time>
          </span>
        )}
        <Button onClick={() => void run.refetch()} disabled={run.isFetching}>
          {run.isRefetching ? t('widget.refreshing') : t('widget.refresh')}
        </Button>
        <Button onClick={onExport} disabled={exporting}>
          {exporting ? t('widget.exporting') : t('widget.export_csv')}
        </Button>
      </div>
    </header>
  );
}
