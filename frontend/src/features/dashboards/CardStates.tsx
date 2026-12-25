import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { canRetry, isForbidden, readErrorMessage } from '../../api/errors';
import type { ChartType } from '../../api/types';
import { Button, buttonClass } from '../../components/Button';
import { RECOVERY_ACTION } from '../../components/ErrorState';
import { Icon } from '../../components/icons';
import { SkeletonBar } from '../../components/Skeleton';
import { t } from '../../i18n';
import { isKpiLike } from './cardKind';
import { formatClock } from './runTime';
import { barStyle } from './charts/BarList';
import { skeletonShape } from './charts/ChartSkeleton';
import { useSubjectText } from '../questions/words';

/** What the states and the header need from the dashboard: how to clear the filters and where the card is edited. */
export interface CardActions {
  /** Set when filters are applied; empty results then suggest clearing them. */
  onClearFilters?: (() => void) | undefined;
  /** Set for whoever may edit the card: the card editor's address. */
  editTo?: string | undefined;
  /** Why a builder may not edit it, shown where "edit" would be. */
  locked?: string | undefined;
  /** For a saved question's card: its page, where its content is changed. */
  questionTo?: string | undefined;
  /** The viewer may keep this card's query as a saved question. */
  savable?: boolean | undefined;
  /** A board's card: a failed refresh leaves its last numbers, and says so. */
  keepsStale?: boolean | undefined;
  /** Words for a failed run when the board's own do not fit: a public page names no cause. */
  describeError?: ((error: unknown) => string) | undefined;
}

// Rows have a fixed height, so a state fills its card and sits in the middle of it.
// A figure card's skeleton leads from the top, like its figure; so does a message in a one-row figure cell.
function stateBox(top: boolean): string {
  return top ? 'flex flex-col' : 'flex flex-1 flex-col justify-center';
}

/** A figure cell one row tall has room for one short sentence and one button, nothing else. */
function isShort(kind: ChartType, rows: number): boolean {
  return isKpiLike(kind) && rows <= 1;
}

// The placeholder rows' values: beside its value, a bar is as many percent wide as its value.
const BAR_VALUES = [76, 55, 30, 25, 23];
const BAR_LARGEST = Math.max(...BAR_VALUES);

/** Pulsing bars in the card's own shape: a figure, a plot, or bar rows. */
export function CardSkeleton({ kind, bars, rows = 3 }: { kind: ChartType; bars: boolean; rows?: number }) {
  let shape: ReactNode;
  if (bars) {
    // Each row takes the list's shape (DESIGN.md, Bar list): the label beside a 16px bar,
    // or in a cell narrower than 320px (292px inside its padding) the label and value on
    // one line and an 8px bar across the row under them.
    shape = BAR_VALUES.map((value) => (
      <span
        key={value}
        className="mt-3 grid grid-cols-[56px_1fr] items-center gap-2.5 @max-[292px]:grid-cols-[minmax(0,1fr)_auto] @max-[292px]:gap-y-1"
      >
        <SkeletonBar className="w-14" />
        <SkeletonBar className="hidden w-16 @max-[292px]:block" />
        <span
          className="block h-4 w-(--bar-inline) animate-pulse rounded-xs bg-skel @max-[292px]:col-span-2 @max-[292px]:h-2 @max-[292px]:w-(--bar-stacked)"
          style={barStyle(value, BAR_LARGEST)}
        />
      </span>
    ));
  } else {
    shape = skeletonShape(kind, rows);
  }
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true" className={stateBox(isKpiLike(kind))}>
      {shape}
    </div>
  );
}

export const STATE_ACTION = `${RECOVERY_ACTION} min-h-11! min-w-11 focus-visible:-outline-offset-2`;

/** The way to fix the card's query, in the editor or on its question's page; a one-row figure cell is too small. */
function OpenInEditor({ kind, rows, actions }: { kind: ChartType; rows: number; actions: CardActions }) {
  const to = actions.editTo ?? actions.questionTo;
  if (isShort(kind, rows) || to === undefined) {
    return null;
  }
  return (
    <Link to={to} className={`${buttonClass()} ${STATE_ACTION} no-underline`}>
      {t(actions.editTo === undefined ? 'question.open' : 'widget.open_editor')}
    </Link>
  );
}

function StateMessage({ short, children, actions }: { short: boolean; children: ReactNode; actions: ReactNode }) {
  return (
    <div className={stateBox(short)}>
      <p className={`text-body wrap-anywhere text-ink-2 text-pretty ${short ? '' : 'mt-2.5'}`}>{children}</p>
      <div className={`flex flex-wrap gap-2 empty:hidden ${short ? 'mt-1.5' : 'mt-3'}`}>{actions}</div>
    </div>
  );
}

/** Why there is nothing to show, and the next step (DESIGN.md: an empty state teaches). */
export function CardEmpty({
  kind, rows = 3, actions, truncated = false,
}: { kind: ChartType; rows?: number; actions: CardActions; truncated?: boolean }) {
  const short = isShort(kind, rows);
  const filtered = !truncated && actions.onClearFilters !== undefined;
  const empty = filtered ? t(short ? 'widget.empty_filtered_short' : 'widget.empty_filtered') : t('widget.empty');
  return (
    <StateMessage
      short={short}
      actions={
        filtered ? (
          <Button className={STATE_ACTION} onClick={actions.onClearFilters}>{t('filters.clear')}</Button>
        ) : <OpenInEditor kind={kind} rows={rows} actions={actions} />
      }
    >
      {truncated ? t('result.first_row_too_large') : empty}
    </StateMessage>
  );
}

/**
 * The cause in one Arabic sentence and a retry. The machine code stays in the
 * server log (DESIGN.md, The Editor-Only SQL Rule). A card the dashboard
 * opened but refused to run is one whose project the user has no grant on,
 * so it says that in the card's own words; a retry cannot help.
 */
export function CardError({
  kind,
  rows = 3,
  error,
  onRetry,
  actions,
}: {
  kind: ChartType;
  rows?: number;
  error: unknown;
  onRetry: () => void;
  actions: CardActions;
}) {
  const words = useSubjectText();
  return (
    <StateMessage
      short={isShort(kind, rows)}
      actions={
        <>
          {canRetry(error) && <Button className={STATE_ACTION} onClick={onRetry}>{t('action.retry')}</Button>}
          <OpenInEditor kind={kind} rows={rows} actions={actions} />
        </>
      }
    >
      <span role="alert">{isForbidden(error) ? words('widget.forbidden') : (actions.describeError ?? readErrorMessage)(error)}</span>
    </StateMessage>
  );
}

/** Over numbers that are older than the last try to refresh them. */
export function CardStale({ at }: { at: number }) {
  return (
    <p role="status" className="flex items-start gap-1.5 text-label text-warn text-pretty">
      <span className="mt-0.75 shrink-0">
        <Icon name="warn" size={14} />
      </span>
      {t('widget.stale').replace('{time}', formatClock(at))}
    </p>
  );
}

/** A card that threw while drawing; `reset` draws it again. */
export function CardRenderFailed({ kind, onRetry }: { kind: ChartType; onRetry: () => void }) {
  const words = useSubjectText();
  return (
    <StateMessage short={isKpiLike(kind)} actions={<Button className={STATE_ACTION} onClick={onRetry}>{t('action.retry')}</Button>}>
      <span role="alert">{words('widget.render_failed')}</span>
    </StateMessage>
  );
}
