import type { UseQueryResult } from '@tanstack/react-query';

import type { QueryResult } from '../../api/types';
import { IconButton } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { CardMenu } from './CardMenu';
import { cardTools } from './cardTools';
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
// title's end on the cell's own fill; on the selected cell they take their
// place in the row, so the title is cut before them. Without hover and on
// phones the row gives way to one menu button (DESIGN.md, Header). Written
// out in full so Tailwind finds every class in the source.
const FLOATING =
  'absolute end-2.5 top-3 bg-panel ps-1.5 opacity-0 transition-opacity duration-150 ease-standard group-hover:bg-cell-hover group-hover:opacity-100 group-focus-within:opacity-100';
const ROW_HIDDEN = '[@media(hover:none)]:hidden max-phone:hidden';
const MENU_SHOWN = 'ms-auto hidden [@media(hover:none)]:flex max-phone:flex';

function Tools({ run, onExport, exporting, onShowSql, compact, selected }: Omit<WidgetHeaderProps, 'title' | 'headingId'>) {
  const tools = cardTools({
    onShowSql,
    selected,
    onRefresh: () => void run.refetch(),
    refreshing: run.isRefetching,
    fetching: run.isFetching,
    onExport,
    exporting,
  });
  const floating = compact && !selected ? FLOATING : 'ms-auto';
  return (
    <>
      <div role="group" aria-label={t('widget.actions')} className={`flex items-center gap-px ${floating} ${ROW_HIDDEN}`}>
        {tools.map((tool) => (
          <IconButton
            key={tool.id}
            size="card"
            label={tool.label}
            aria-pressed={tool.pressed}
            onClick={tool.onSelect}
            disabled={tool.disabled}
            className={tool.pressed === true ? 'bg-accent-wash text-accent-text' : ''}
          >
            <Icon name={tool.icon} size={15} className={tool.spinning ? 'animate-spin' : ''} />
          </IconButton>
        ))}
      </div>
      <div className={MENU_SHOWN}>
        <CardMenu tools={tools} />
      </div>
    </>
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
