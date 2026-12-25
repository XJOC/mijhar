import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import type { QueryResult } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { AlertBell } from './AlertBell';
import { CardMenu } from './CardMenu';
import type { CardTool } from './cardTools';
import { formatRunTime } from './runTime';
import { CARD_TOOL } from './toolStyles';

interface WidgetHeaderProps {
  title: string;
  headingId: string;
  run: UseQueryResult<QueryResult>;
  /** Numbers are on show, also the ones a failed refresh left. */
  answered: boolean;
  tools: CardTool[];
  /** Opens the card large over the page. */
  onEnlarge: () => void;
  /** The card shows a saved question, which a mark beside its title says. */
  saved?: boolean;
  /** Figure and bar cells: their row has no room for a title on two lines. */
  compact: boolean;
  /** The card stands on the brand's colour. */
  lead?: boolean;
  /** Set for admins when the card reads another project than its dashboard's. */
  databaseName: string | null;
  /** A KPI series' period ("ديسمبر 2026"), shown beside the title. */
  period?: string | null;
}

/**
 * When a result arrived, as hh:mm:ss: on a page of one answer. A board says it once for all of its cards
 * (`BoardRefresh`) and each card's menu says its own.
 */
export function Freshness({ run }: { run: UseQueryResult<QueryResult> }) {
  if (!run.isSuccess) {
    return null;
  }
  return (
    <span title={t('widget.last_run')} className="inline-flex items-center gap-1 text-label-small whitespace-nowrap text-muted max-phone:hidden">
      <Icon name="clock" size={14} />
      <span className="sr-only">{t('widget.last_run')} </span>
      <time dateTime={new Date(run.dataUpdatedAt).toISOString()} dir="ltr" className="font-figure text-figure-small">
        {formatRunTime(run.dataUpdatedAt)}
      </time>
    </span>
  );
}

interface ToolsProps {
  tools: CardTool[];
  /** The editor's preview draws the tools as the board would, but they do nothing there. */
  inert: boolean;
  onEnlarge: (() => void) | undefined;
  title: string;
  /** When the card's own result arrived, which its menu says. */
  ranAt: number | undefined;
}

/**
 * The two buttons every card shows, after the bell of a card that has alerts. A narrow tile, such as one of two on a
 * phone, has room for "…" alone beside its title, so "enlarge" is in its menu there. On a phone a pinned bell has no
 * room beside it either: those tools stand at the card's foot, so nothing comes between the title and its figure.
 */
function Tools({ tools, inert, onEnlarge, title, ranAt }: ToolsProps) {
  // A public card has nothing to act on.
  if (tools.length === 0 && onEnlarge === undefined) {
    return null;
  }
  // A card that has alerts shows its bell outside the menu (docs/design/alerts.md).
  const bell = tools.find((tool) => tool.id === 'alert');
  const pinned = bell !== undefined && bell.summary.count > 0;
  // With no menu to hold it, "enlarge" keeps its own button.
  const folds = tools.length > 0 && onEnlarge !== undefined;
  const place = pinned ? 'max-phone:@max-[200px]:order-last max-phone:@max-[200px]:mt-auto max-phone:@max-[200px]:-mb-3' : 'max-phone:@max-[200px]:order-1';
  return (
    <div data-card-tools="" role="group" aria-label={t('widget.actions')} inert={inert} className={`-me-2.5 ms-auto flex shrink-0 items-center gap-px @max-[200px]:-mt-1 max-phone:-my-2 max-phone:-me-3 max-phone:gap-0 max-phone:@max-[200px]:my-0 max-phone:@max-[200px]:-mt-2.5 ${place} ${inert ? 'opacity-60' : ''}`}>
      {pinned && <AlertBell tool={bell} />}
      {/* Every card has one, so its name says which card; the tooltip stays the one word. */}
      <button type="button" aria-label={t('board.enlarge_named').replace('{name}', title)} title={t('board.enlarge')} data-card-enlarge="" data-tool="" onClick={onEnlarge} className={`${CARD_TOOL} ${folds ? '@max-[200px]:hidden' : ''}`}>
        <Icon name="enlarge" size={18} />
      </button>
      <CardMenu tools={pinned ? tools.filter((tool) => tool.id !== 'alert') : tools} ranAt={ranAt} onEnlarge={folds ? onEnlarge : undefined} />
    </div>
  );
}

interface CardHeaderProps {
  title: string;
  headingId: string;
  truncated: boolean;
  /** Figure and bar cells: their row has no room for a title on two lines. */
  compact: boolean;
  /** What an editor's preview says of its result, where the cell has the room. */
  stamp?: ReactNode;
  tools: CardTool[];
  inert?: boolean;
  /** Set on a board's cards, which open large. */
  onEnlarge?: (() => void) | undefined;
  /** The card's database, shown to admins when the board reads from more than one. */
  databaseName?: string | null;
  /** A KPI series' period or a chart's year and unit, in muted text after the title. A figure card drops its period
   * in a narrow cell, where the comparison line names it. */
  period?: string | null;
  /** The card shows a saved question. */
  saved?: boolean;
  /** The card stands on the brand's colour. */
  lead?: boolean;
  ranAt?: number | undefined;
}

/** What tells a saved question's card from a card of its own. */
function SavedMark({ className }: { className: string }) {
  return (
    <span title={t('question.saved')} className={`shrink-0 text-muted ${className}`}>
      <Icon name="bookmark" size={14} />
      <span className="sr-only">{t('question.saved')}</span>
    </span>
  );
}

/** Which database an admin's card reads, when the board mixes them (PROJECT_PLAN 2.13). */
function DatabaseTag({ name, className }: { name: string; className: string }) {
  return (
    <span
      title={`${t('widget.from_database')} ${name}`}
      className={`inline-flex h-5.5 max-w-32 shrink-0 items-center rounded-xs border border-seam px-2 text-label-small text-muted ${className}`}
    >
      <span className="sr-only">{t('widget.from_database')} </span>
      <span className="truncate">{name}</span>
    </span>
  );
}

// Across a phone the words wrap by themselves, so a period that has no room beside its title goes under it, whole, and the
// tools stay on the first line. Everywhere else each of them is a part of the header's own row.
const WORDS =
  'contents max-phone:@min-[201px]:flex max-phone:@min-[201px]:min-h-tool max-phone:@min-[201px]:min-w-0 max-phone:@min-[201px]:grow max-phone:@min-[201px]:flex-wrap max-phone:@min-[201px]:content-center max-phone:@min-[201px]:items-center max-phone:@min-[201px]:gap-x-2';

/** The title, how complete the result is, and the card's actions. The title is quiet: what is under it is the answer. */
export function CardHeader({ title, headingId, truncated, compact, stamp, tools, inert = false, onEnlarge, databaseName = null, period = null, saved = false, lead = false, ranAt }: CardHeaderProps) {
  // A narrow tile's header is two title lines tall whatever the title, so the figures of neighbours share one line.
  // Two up on a phone, the title and "…" share the first row, and every other mark goes under them.
  const under = 'max-phone:@max-[200px]:order-2';
  return (
    // On the brand's field the words are the field's own ink; the menus that open from the tools are not on it.
    <header className={`flex min-h-tool items-center gap-2 max-phone:@min-[201px]:items-start @max-[200px]:min-h-15 max-phone:@max-[200px]:min-h-14 @max-[200px]:flex-wrap @max-[200px]:content-start @max-[200px]:items-start @max-[200px]:pt-1 max-phone:@max-[200px]:pt-0 ${lead ? '*:not-data-card-tools:on-field **:data-tool:on-field' : ''}`}>
      <div className={WORDS}>
        <h2
          id={headingId}
          title={title}
          // A figure card's row has no room for a second line, except on phones, where it grows. Two up, the title
          // takes what "…" leaves of its row and is never cut.
          className={`min-w-0 shrink text-title-card @max-[200px]:grow @max-[200px]:basis-18 max-phone:@max-[200px]:basis-[calc(100%-2.75rem)] font-medium text-ink-2 ${compact ? 'truncate @max-[200px]:line-clamp-2 @max-[200px]:whitespace-normal max-phone:line-clamp-2 max-phone:whitespace-normal max-phone:@max-[200px]:line-clamp-none' : 'line-clamp-2'}`}
        >
          {title}
        </h2>
        {saved && <SavedMark className={under} />}
        {period !== null && <span className={`text-label text-muted ${under} ${compact ? 'min-w-0 shrink-[4] truncate @max-[240px]:hidden' : 'shrink-0 whitespace-nowrap'}`}>{period}</span>}
        {truncated && (
          <span
            title={t('table.truncated')}
            className={`inline-flex h-5.5 shrink-0 items-center rounded-xs border border-seam-strong px-2 text-label-small text-muted ${under}`}
          >
            {t('widget.truncated')}
          </span>
        )}
        {stamp !== undefined && stamp !== null && <span className={compact ? 'ms-auto @max-[300px]:hidden' : 'contents'}>{stamp}</span>}
        {databaseName !== null && <DatabaseTag name={databaseName} className={under} />}
      </div>
      <Tools tools={tools} inert={inert} onEnlarge={onEnlarge} title={title} ranAt={ranAt} />
    </header>
  );
}

/** The board's header for a card that runs on its own. */
export function WidgetHeader({ title, headingId, run, answered, tools, onEnlarge, compact, databaseName, period = null, saved = false, lead = false }: WidgetHeaderProps) {
  return (
    <CardHeader
      title={title}
      headingId={headingId}
      truncated={answered && run.fetchStatus === 'idle' && run.data?.truncated === true}
      compact={compact}
      ranAt={answered ? run.dataUpdatedAt : undefined}
      lead={lead}
      tools={tools}
      onEnlarge={onEnlarge}
      databaseName={databaseName}
      period={period}
      saved={saved}
    />
  );
}
