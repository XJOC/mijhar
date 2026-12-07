import type { UseQueryResult } from '@tanstack/react-query';

import type { QueryResult } from '../../api/types';
import { IconButton } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { formatRunTime } from './runTime';

interface WidgetHeaderProps {
  title: string;
  headingId: string;
  run: UseQueryResult<QueryResult>;
  onExport: () => void;
  exporting: boolean;
  /** Set for admins; opens the card's query beside the board. */
  onShowSql?: (() => void) | undefined;
  /** KPI and bar cells: the figure leads, so the time moves to the foot and the tools show on hover. */
  compact: boolean;
  selected: boolean;
}

/**
 * When the card's result arrived, as hh:mm:ss. In a header it gives way to
 * the title when the cell is narrow, so the title is never squeezed out.
 */
export function Freshness({ run, inHeader = false }: { run: UseQueryResult<QueryResult>; inHeader?: boolean }) {
  if (!run.isSuccess) {
    return null;
  }
  return (
    <span className={`text-label whitespace-nowrap text-muted max-phone:hidden ${inHeader ? '@max-[340px]:hidden' : ''}`}>
      {t('widget.last_run')}{' '}
      <time dateTime={new Date(run.dataUpdatedAt).toISOString()} dir="ltr" className="font-mono text-mono-small">
        {formatRunTime(run.dataUpdatedAt)}
      </time>
    </span>
  );
}

// On KPI and bar cells the tools fade in on hover or focus, floating over the
// title's end on the cell's own fill. Where they always show (without hover,
// on phones, or on the selected cell) they take their place in the row instead,
// so the title is cut before them and nothing overlaps. Written out in full so
// Tailwind finds every class in the source.
const FLOATING =
  'absolute end-2.5 top-3 bg-panel ps-1.5 opacity-0 transition-opacity duration-150 ease-standard group-hover:bg-cell-hover group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:static [@media(hover:none)]:ms-auto [@media(hover:none)]:ps-0 [@media(hover:none)]:opacity-100 max-phone:static max-phone:ms-auto max-phone:ps-0 max-phone:opacity-100';

function Tools({ run, onExport, exporting, onShowSql, compact, selected }: Omit<WidgetHeaderProps, 'title' | 'headingId'>) {
  const floating = compact && !selected ? FLOATING : 'ms-auto';
  return (
    <div role="group" aria-label={t('widget.actions')} className={`flex items-center gap-px ${floating}`}>
      {onShowSql !== undefined && (
        <IconButton
          size="card"
          label={t('widget.show_sql')}
          aria-pressed={selected}
          onClick={onShowSql}
          className={selected ? 'bg-accent-wash text-accent-text' : ''}
        >
          <Icon name="sql" size={15} />
        </IconButton>
      )}
      <IconButton
        size="card"
        label={run.isRefetching ? t('widget.refreshing') : t('widget.refresh')}
        onClick={() => void run.refetch()}
        disabled={run.isFetching}
      >
        <Icon name="refresh" size={15} className={run.isRefetching ? 'animate-spin' : ''} />
      </IconButton>
      <IconButton size="card" label={exporting ? t('widget.exporting') : t('widget.export_csv')} onClick={onExport} disabled={exporting}>
        <Icon name="download" size={15} />
      </IconButton>
    </div>
  );
}

/** The title, how fresh and complete the result is, and the card's actions. */
export function WidgetHeader({ title, headingId, ...tools }: WidgetHeaderProps) {
  return (
    <header className="flex min-h-7 items-center gap-2">
      <h2
        id={headingId}
        title={title}
        className={`min-w-0 shrink truncate text-title-card ${tools.compact ? 'font-medium text-ink-2' : 'font-semibold'}`}
      >
        {title}
      </h2>
      {tools.run.data?.truncated === true && (
        <span
          title={t('table.truncated')}
          className="inline-flex h-5.5 shrink-0 items-center rounded-sm border border-seam-strong px-2 text-label-small text-muted"
        >
          {t('widget.truncated')}
        </span>
      )}
      {!tools.compact && <Freshness run={tools.run} inHeader />}
      <Tools {...tools} />
    </header>
  );
}
