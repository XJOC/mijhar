import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { isForbidden } from '../../api/errors';
import type { QueryResult } from '../../api/types';
import { IconButton } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { CardMenu } from './CardMenu';
import { DownloadMenu } from './DownloadMenu';
import { cardTools, type CardTool } from './cardTools';
import { formatRunTime } from './runTime';

interface WidgetHeaderProps {
  title: string;
  headingId: string;
  run: UseQueryResult<QueryResult>;
  onExport: () => void;
  onExportXlsx: () => void;
  onExportPdf: () => void;
  exporting: boolean;
  /** Set for admins: the card editor's address. */
  editTo?: string | undefined;
  /** KPI and bar cells: the figure leads, so the time moves to the foot and the tools show on hover. */
  compact: boolean;
  /** Set for admins when the card reads another project than its dashboard's. */
  projectName: string | null;
  /** A KPI series' period ("ديسمبر 2026"), shown beside the title. */
  period?: string | null;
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
// title's end on the cell's own fill. Without hover and on phones the row
// gives way to one menu button (DESIGN.md, Header). Written out in full so
// Tailwind finds every class in the source.
const FLOATING =
  'absolute end-2.5 top-3 bg-panel ps-1.5 opacity-0 transition-opacity duration-150 ease-standard group-hover:bg-cell-hover group-hover:opacity-100 group-focus-within:opacity-100';
const ROW_HIDDEN = '[@media(hover:none)]:hidden max-phone:hidden';
const MENU_SHOWN = 'ms-auto hidden [@media(hover:none)]:flex max-phone:flex';
// IconButton's card size, for the one tool that is a link.
const LINK_ICON =
  'grid size-6.5 shrink-0 place-items-center rounded-sm text-muted no-underline transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink';

interface ToolsProps {
  tools: CardTool[];
  compact: boolean;
  /** The editor's preview draws the tools as the board would, but they do nothing there. */
  inert: boolean;
}

function Tools({ tools, compact, inert }: ToolsProps) {
  // A running download keeps the tools on show, even on a card that hides them until hover.
  const busy = tools.some((tool) => tool.id === 'download' && tool.disabled);
  const floating = compact ? (busy ? FLOATING.replace('opacity-0', 'opacity-100') : FLOATING) : 'ms-auto';
  if (tools.length === 0) {
    return null;
  }
  return (
    <>
      <div role="group" aria-label={t('widget.actions')} inert={inert} className={`flex items-center gap-px ${floating} ${ROW_HIDDEN}`}>
        {tools.map((tool) => {
          if (tool.id === 'edit') {
            // Dimmed when inert, like the disabled buttons beside it; inert already stops the click.
            return (
              <Link key={tool.id} to={tool.to} aria-label={tool.label} title={tool.label} className={`${LINK_ICON} ${inert ? 'opacity-60' : ''}`}>
                <Icon name={tool.icon} size={15} />
              </Link>
            );
          }
          if (tool.id === 'download') {
            return <DownloadMenu key={tool.id} tool={tool} />;
          }
          return (
            <IconButton key={tool.id} size="card" label={tool.label} onClick={tool.onSelect} disabled={tool.disabled || inert}>
              <Icon name={tool.icon} size={15} className={tool.spinning ? 'animate-spin' : ''} />
            </IconButton>
          );
        })}
      </div>
      <div inert={inert} className={MENU_SHOWN}>
        <CardMenu tools={tools} />
      </div>
    </>
  );
}

interface CardHeaderProps {
  title: string;
  headingId: string;
  truncated: boolean;
  /** KPI and bar cells: the figure leads, so the time moves to the foot and the tools show on hover. */
  compact: boolean;
  /** How fresh the result is, shown in the header unless the cell is compact. */
  stamp: ReactNode;
  tools: CardTool[];
  inert?: boolean;
  /** The card's project, shown to admins when it is not the dashboard's. */
  projectName?: string | null;
  /** A KPI series' period, in muted text after the title; the comparison line names it when the cell is narrow. */
  period?: string | null;
}

/** Which database an admin's card reads, when the board mixes projects (PROJECT_PLAN 2.13). */
function ProjectTag({ name }: { name: string }) {
  return (
    <span
      title={`${t('widget.from_project')} ${name}`}
      className="inline-flex h-5.5 max-w-32 shrink-0 items-center rounded-sm border border-seam px-2 text-label-small text-muted"
    >
      <span className="sr-only">{t('widget.from_project')} </span>
      <span className="truncate">{name}</span>
    </span>
  );
}

/** The title, how fresh and complete the result is, and the card's actions. */
export function CardHeader({ title, headingId, truncated, compact, stamp, tools, inert = false, projectName = null, period = null }: CardHeaderProps) {
  return (
    <header className="flex min-h-7 items-center gap-2">
      <h2
        id={headingId}
        title={title}
        className={`min-w-0 shrink truncate text-title-card ${compact ? 'font-medium text-ink-2' : 'font-semibold'}`}
      >
        {title}
      </h2>
      {period !== null && <span className="shrink-0 text-label whitespace-nowrap text-muted @max-[240px]:hidden">{period}</span>}
      {truncated && (
        <span
          title={t('table.truncated')}
          className="inline-flex h-5.5 shrink-0 items-center rounded-sm border border-seam-strong px-2 text-label-small text-muted"
        >
          {t('widget.truncated')}
        </span>
      )}
      {!compact && stamp}
      {projectName !== null && <ProjectTag name={projectName} />}
      <Tools tools={tools} compact={compact} inert={inert} />
    </header>
  );
}

/** The board's header for a card that runs on its own. */
export function WidgetHeader({ title, headingId, run, onExport, onExportXlsx, onExportPdf, exporting, editTo, compact, projectName, period = null }: WidgetHeaderProps) {
  const tools = cardTools({
    editTo,
    onRefresh: () => void run.refetch(),
    refreshing: run.isRefetching,
    fetching: run.isFetching,
    onExport,
    onExportXlsx,
    onExportPdf,
    exporting,
    forbidden: run.isError && isForbidden(run.error),
  });
  return (
    <CardHeader
      title={title}
      headingId={headingId}
      truncated={run.data?.truncated === true}
      compact={compact}
      stamp={<Freshness run={run} inHeader />}
      tools={tools}
      projectName={projectName}
      period={period}
    />
  );
}
