import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import type { QueryResult } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { AlertBell } from './AlertBell';
import { CardMenu } from './CardMenu';
import type { CardTool } from './cardTools';
import { formatRunTime } from './runTime';

interface WidgetHeaderProps {
  title: string;
  headingId: string;
  run: UseQueryResult<QueryResult>;
  tools: CardTool[];
  /** Opens the card large over the page. */
  onEnlarge: () => void;
  /** The card shows a saved question, which a mark beside its title says. */
  saved?: boolean;
  /** KPI and bar cells: the figure leads, so the time moves to the foot. */
  compact: boolean;
  /** Set for admins when the card reads another project than its dashboard's. */
  databaseName: string | null;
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
    <span title={t('widget.last_run')} className={`inline-flex items-center gap-1 text-label-small whitespace-nowrap text-muted max-phone:hidden ${inHeader ? '@max-[340px]:hidden' : ''}`}>
      <Icon name="clock" size={14} />
      <span className="sr-only">{t('widget.last_run')} </span>
      <time dateTime={new Date(run.dataUpdatedAt).toISOString()} dir="ltr" className="font-mono text-mono-small">
        {formatRunTime(run.dataUpdatedAt)}
      </time>
    </span>
  );
}

// 28px drawn and 40px to touch, the extra being an invisible layer. Quiet, so a board of twenty cards
// is not forty loud buttons.
const ENLARGE =
  'relative grid size-tool shrink-0 place-items-center rounded-sm text-muted transition-colors duration-150 ease-standard after:absolute after:-inset-1.5 hover:bg-panel-2 hover:text-ink max-phone:size-11 max-phone:after:hidden';

interface ToolsProps {
  tools: CardTool[];
  /** The editor's preview draws the tools as the board would, but they do nothing there. */
  inert: boolean;
  onEnlarge: (() => void) | undefined;
  title: string;
}

/**
 * The two buttons every card shows, after the bell of a card that has alerts. In a two-up phone cell they stand at the
 * card's foot, so nothing comes between the title and its figure.
 */
function Tools({ tools, inert, onEnlarge, title }: ToolsProps) {
  // A public card has nothing to act on.
  if (tools.length === 0 && onEnlarge === undefined) {
    return null;
  }
  // A card that has alerts shows its bell outside the menu (docs/design/alerts.md).
  const bell = tools.find((tool) => tool.id === 'alert');
  const pinned = bell !== undefined && bell.summary.count > 0;
  return (
    <div data-card-tools="" role="group" aria-label={t('widget.actions')} inert={inert} className={`ms-auto flex shrink-0 items-center gap-px max-phone:-my-2 max-phone:-me-3 max-phone:gap-0 max-phone:@max-[200px]:order-last max-phone:@max-[200px]:mt-auto max-phone:@max-[200px]:-mb-3 ${inert ? 'opacity-60' : ''}`}>
      {pinned && <AlertBell tool={bell} />}
      {/* Every card has one, so its name says which card; the tooltip stays the one word. */}
      <button type="button" aria-label={t('board.enlarge_named').replace('{name}', title)} title={t('board.enlarge')} data-card-enlarge="" onClick={onEnlarge} className={ENLARGE}>
        <Icon name="enlarge" size={16} />
      </button>
      <CardMenu tools={pinned ? tools.filter((tool) => tool.id !== 'alert') : tools} />
    </div>
  );
}

interface CardHeaderProps {
  title: string;
  headingId: string;
  truncated: boolean;
  /** KPI and bar cells: the figure leads, so the time moves to the foot. */
  compact: boolean;
  /** How fresh the result is, shown in the header unless the cell is compact. */
  stamp: ReactNode;
  tools: CardTool[];
  inert?: boolean;
  /** Set on a board's cards, which open large. */
  onEnlarge?: (() => void) | undefined;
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
export function CardHeader({ title, headingId, truncated, compact, stamp, tools, inert = false, onEnlarge, databaseName = null, period = null, saved = false }: CardHeaderProps) {
  return (
    <header className="flex min-h-tool items-center gap-2 @max-[200px]:flex-wrap max-phone:@max-[200px]:contents">
      <h2
        id={headingId}
        title={title}
        // A figure card's row has no room for a second line, except on phones, where it grows. There two 44px
        // targets would leave a two-up title a word to a line, so they take a row of their own.
        className={`min-w-0 shrink text-title-card @max-[200px]:grow @max-[200px]:basis-18 max-phone:@max-[200px]:basis-auto max-phone:@max-[200px]:grow-0 max-phone:@max-[200px]:shrink-0 ${compact ? 'truncate font-medium text-ink-2 @max-[200px]:line-clamp-2 @max-[200px]:whitespace-normal max-phone:line-clamp-2 max-phone:whitespace-normal' : 'line-clamp-2 font-semibold'}`}
      >
        {title}
      </h2>
      {saved && <SavedMark />}
      {period !== null && <span className="min-w-0 shrink-[4] truncate text-label text-muted @max-[240px]:hidden">{period}</span>}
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
      <Tools tools={tools} inert={inert} onEnlarge={onEnlarge} title={title} />
    </header>
  );
}

/** The board's header for a card that runs on its own. */
export function WidgetHeader({ title, headingId, run, tools, onEnlarge, compact, databaseName, period = null, saved = false }: WidgetHeaderProps) {
  return (
    <CardHeader
      title={title}
      headingId={headingId}
      truncated={run.data?.truncated === true}
      compact={compact}
      stamp={<Freshness run={run} inHeader />}
      tools={tools}
      onEnlarge={onEnlarge}
      databaseName={databaseName}
      period={period}
      saved={saved}
    />
  );
}
