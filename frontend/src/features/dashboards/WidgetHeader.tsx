import type { UseQueryResult } from '@tanstack/react-query';
import { useSyncExternalStore, type ReactNode } from 'react';
import { Link } from 'react-router';

import type { QueryResult } from '../../api/types';
import { IconButton } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { AlertBell } from './AlertBell';
import { accessRefused } from './AnalyticCard';
import { CardMenu } from './CardMenu';
import { DownloadMenu } from './DownloadMenu';
import { cardTools, type CardTool, type CardToolState } from './cardTools';
import { LockButton } from './Lock';
import { formatRunTime } from './runTime';
import { BUTTON_ICON, LINK_ICON } from './toolStyles';

interface WidgetHeaderProps {
  title: string;
  headingId: string;
  run: UseQueryResult<QueryResult>;
  onExport?: () => void;
  onExportXlsx?: () => void;
  onExportPdf?: () => void;
  exporting: boolean;
  /** Set for whoever may edit the card: the card editor's address. */
  editTo?: string | undefined;
  /** Why a builder may not edit it. */
  locked?: string | undefined;
  /** The card shows a saved question, which a mark beside its title says. */
  saved?: boolean;
  /** The page of that question, for who sees its folder. */
  questionTo?: string | undefined;
  /** Saves the card's own query as a question; set for who may. */
  onSave?: (() => void) | undefined;
  /** KPI and bar cells: the figure leads, so the time moves to the foot and the tools show on hover. */
  compact: boolean;
  /** Set for admins when the card reads another project than its dashboard's. */
  databaseName: string | null;
  /** A KPI series' period ("ديسمبر 2026"), shown beside the title. */
  period?: string | null;
  /** Set for admins on a card that runs a query: the bell and what it opens. */
  alert?: CardToolState['alert'];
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
    <span title={t('widget.last_run')} className={`inline-flex items-center gap-1 text-label-small whitespace-nowrap text-muted max-phone:hidden ${inHeader ? '@max-[340px]:hidden' : ''}`}>
      <Icon name="clock" size={14} />
      <span className="sr-only">{t('widget.last_run')} </span>
      <time dateTime={new Date(run.dataUpdatedAt).toISOString()} dir="ltr" className="font-mono text-mono-small">
        {formatRunTime(run.dataUpdatedAt)}
      </time>
    </span>
  );
}

// The tools fade in on hover or focus, floating over the
// title's end on the cell's own fill. Without hover and on phones the row
// gives way to one menu button (DESIGN.md, Header). Written out in full so
// Tailwind finds every class in the source.
const FLOATING =
  'absolute end-2.5 top-3 bg-panel ps-1.5 opacity-0 has-[[aria-expanded=true]]:opacity-100 transition-opacity duration-150 ease-standard group-hover:bg-cell-hover group-hover:opacity-100 group-focus-within:opacity-100';

// A second, hidden set of actions would mount links and popovers on every card.
const menuMedia = globalThis.matchMedia?.('(hover: none), (width < 761px)');

function watchMenu(notify: () => void) {
  menuMedia?.addEventListener('change', notify);
  return () => menuMedia?.removeEventListener('change', notify);
}

const showsMenu = () => menuMedia?.matches ?? false;

interface ToolsProps {
  tools: CardTool[];
  /** The editor's preview draws the tools as the board would, but they do nothing there. */
  inert: boolean;
}

function ToolButton({ tool, inert }: { tool: CardTool; inert: boolean }) {
  switch (tool.id) {
    case 'edit':
    case 'question':
      // Dimmed when inert, like the disabled buttons beside it; inert already stops the click.
      return (
        <Link to={tool.to} aria-label={tool.label} title={tool.label} className={`${LINK_ICON} ${inert ? 'opacity-60' : ''}`}>
          <Icon name={tool.icon} size={16} className={tool.id === 'question' ? 'rtl:-scale-x-100' : ''} />
        </Link>
      );
    case 'save':
      return (
        <IconButton size="card" label={tool.label} onClick={tool.onSelect} disabled={inert}>
          <Icon name={tool.icon} size={16} />
        </IconButton>
      );
    case 'locked':
      return <LockButton reason={tool.reason} label={tool.label} className={BUTTON_ICON} />;
    case 'download':
      return <DownloadMenu tool={tool} />;
    case 'alert':
      return <AlertBell tool={tool} />;
    case 'refresh':
      return (
        <IconButton size="card" label={tool.label} onClick={tool.onSelect} disabled={tool.disabled || inert}>
          <Icon name={tool.icon} size={16} className={tool.spinning ? 'animate-spin' : ''} />
        </IconButton>
      );
  }
}

function Tools({ tools, inert }: ToolsProps) {
  const menu = useSyncExternalStore(watchMenu, showsMenu, showsMenu);
  if (tools.length === 0) {
    return null;
  }
  if (menu) {
    return (
      <div data-card-tools="" inert={inert} className="ms-auto flex">
        <CardMenu tools={tools} />
      </div>
    );
  }
  // A running download keeps the tools on show, even on a card that hides them until hover.
  const busy = tools.some((tool) => tool.id === 'download' && tool.disabled);
  // A card that has alerts shows its bell always (docs/design/alerts.md), so on a card whose tools fade in on
  // hover the bell stands apart at the end and the faded tools make room for it.
  const bell = tools.find((tool) => tool.id === 'alert');
  const pinned = bell !== undefined && bell.summary.count > 0;
  const shown = pinned ? tools.filter((tool) => tool.id !== 'alert') : tools;
  const faded = busy ? FLOATING.replace('opacity-0', 'opacity-100') : FLOATING;
  const floating = pinned ? faded.replace('end-2.5', 'end-10') : faded;
  return (
    <>
      {pinned && (
        <div data-card-tools="" inert={inert} className="absolute end-2.5 top-3">
          <AlertBell tool={bell} />
        </div>
      )}
      <div data-card-tools="" role="group" aria-label={t('widget.actions')} inert={inert} className={`flex items-center gap-px ${floating}`}>
        {shown.map((tool) => (
          <ToolButton key={tool.id} tool={tool} inert={inert} />
        ))}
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
  /** The card's database, shown to admins when the board reads from more than one. */
  databaseName?: string | null;
  /** A KPI series' period, in muted text after the title; the comparison line names it when the cell is narrow. */
  period?: string | null;
  /** The card shows a saved question. */
  saved?: boolean;
}

/** What tells a saved question's card from a card of its own. */
function SavedMark() {
  return (
    <span title={t('question.saved')} className="shrink-0 text-muted">
      <Icon name="bookmark" size={14} />
      <span className="sr-only">{t('question.saved')}</span>
    </span>
  );
}

/** Which database an admin's card reads, when the board mixes them (PROJECT_PLAN 2.13). */
function DatabaseTag({ name }: { name: string }) {
  return (
    <span
      title={`${t('widget.from_database')} ${name}`}
      className="inline-flex h-5.5 max-w-32 shrink-0 items-center rounded-sm border border-seam px-2 text-label-small text-muted"
    >
      <span className="sr-only">{t('widget.from_database')} </span>
      <span className="truncate">{name}</span>
    </span>
  );
}

/** The title, how fresh and complete the result is, and the card's actions. */
export function CardHeader({ title, headingId, truncated, compact, stamp, tools, inert = false, databaseName = null, period = null, saved = false }: CardHeaderProps) {
  return (
    <header className="flex min-h-tool items-center gap-2">
      <h2
        id={headingId}
        title={title}
        // A figure card's row has no room for a second line, except on phones, where it grows.
        className={`min-w-0 shrink text-title-card ${compact ? 'truncate font-medium text-ink-2 @max-[200px]:line-clamp-2 @max-[200px]:whitespace-normal max-phone:line-clamp-2 max-phone:whitespace-normal' : 'line-clamp-2 font-semibold'}`}
      >
        {title}
      </h2>
      {saved && <SavedMark />}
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
      {databaseName !== null && <DatabaseTag name={databaseName} />}
      <Tools tools={tools} inert={inert} />
    </header>
  );
}

/** The board's header for a card that runs on its own. */
export function WidgetHeader(props: WidgetHeaderProps) {
  const { title, headingId, run, onExport, onExportXlsx, onExportPdf, exporting, compact, databaseName, period = null, alert } = props;
  const tools = cardTools({
    editTo: props.editTo,
    locked: props.locked,
    questionTo: props.questionTo,
    onSave: props.onSave,
    onRefresh: () => void run.refetch(),
    refreshing: run.isRefetching,
    fetching: !run.isEnabled || run.fetchStatus !== 'idle',
    onExport: onExport ?? (() => undefined),
    onExportXlsx,
    onExportPdf,
    exporting,
    forbidden: accessRefused(run),
    alert,
  });
  return (
    <CardHeader
      title={title}
      headingId={headingId}
      truncated={run.isSuccess && run.fetchStatus === 'idle' && run.data.truncated}
      compact={compact}
      stamp={<Freshness run={run} inHeader />}
      tools={onExport ? tools : tools.filter(tool => tool.id !== 'download')}
      databaseName={databaseName}
      period={period}
      saved={props.saved === true}
    />
  );
}
