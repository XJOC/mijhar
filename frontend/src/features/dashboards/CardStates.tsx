import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { canRetry, errorMessage, isForbidden } from '../../api/errors';
import type { ChartType } from '../../api/types';
import { Button, buttonClass } from '../../components/Button';
import { SkeletonBar } from '../../components/Skeleton';
import { t } from '../../i18n';
import { barStyle } from './charts/BarList';

/** What the states and the header need from the dashboard: how to clear the filters and where the card is edited. */
export interface CardActions {
  /** Set when filters are applied; empty results then suggest clearing them. */
  onClearFilters?: (() => void) | undefined;
  /** Set for admins: the card editor's address. */
  editTo?: string | undefined;
}

// Rows have a fixed height, so a state fills its card and sits in the middle of it.
function stateBox(kind: ChartType): string {
  return kind === 'kpi' ? 'flex flex-col' : 'flex flex-1 flex-col justify-center';
}

// The placeholder rows' values: beside its value, a bar is as many percent wide as its value.
const BAR_VALUES = [76, 55, 30, 25, 23];
const BAR_LARGEST = Math.max(...BAR_VALUES);

/** Pulsing bars in the card's own shape: a figure, a plot, or bar rows. */
export function CardSkeleton({ kind, bars }: { kind: ChartType; bars: boolean }) {
  let shape: ReactNode;
  if (kind === 'kpi') {
    shape = (
      <>
        <SkeletonBar className="mt-1 h-6 w-4/5" />
        <SkeletonBar className="mt-2.5 w-2/3" />
      </>
    );
  } else if (bars) {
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
          className="block h-4 w-(--bar-inline) animate-pulse rounded-sm bg-skel @max-[292px]:col-span-2 @max-[292px]:h-2 @max-[292px]:w-(--bar-stacked)"
          style={barStyle(value, BAR_LARGEST)}
        />
      </span>
    ));
  } else {
    shape = (
      <>
        <SkeletonBar className="w-2/5" />
        <SkeletonBar className="mt-4 h-42.5" />
        <SkeletonBar className="mt-2.5 w-7/10" />
      </>
    );
  }
  return (
    <div role="status" aria-label={t('state.loading')} aria-busy="true" className={stateBox(kind)}>
      {shape}
    </div>
  );
}

/** For admins, the way to fix the card's query; a KPI cell is too small for it. */
function OpenInEditor({ kind, actions }: { kind: ChartType; actions: CardActions }) {
  if (kind === 'kpi' || actions.editTo === undefined) {
    return null;
  }
  return (
    <Link to={actions.editTo} className={`${buttonClass()} no-underline`}>
      {t('widget.open_editor')}
    </Link>
  );
}

function StateMessage({ kind, children, actions }: { kind: ChartType; children: ReactNode; actions: ReactNode }) {
  return (
    <div className={stateBox(kind)}>
      <p className="mt-2.5 text-control text-ink-2 text-pretty">{children}</p>
      <div className="mt-3 flex flex-wrap gap-2">{actions}</div>
    </div>
  );
}

/** Why there is nothing to show, and the next step (DESIGN.md: an empty state teaches). */
export function CardEmpty({ kind, actions }: { kind: ChartType; actions: CardActions }) {
  const filtered = actions.onClearFilters !== undefined;
  return (
    <StateMessage
      kind={kind}
      actions={
        filtered ? <Button onClick={actions.onClearFilters}>{t('filters.clear')}</Button> : <OpenInEditor kind={kind} actions={actions} />
      }
    >
      {filtered ? t('widget.empty_filtered') : t('widget.empty')}
    </StateMessage>
  );
}

/**
 * The cause in one Arabic sentence and a retry. The machine code stays in the
 * server log (DESIGN.md, The Editor-Only SQL Rule). A card the dashboard
 * opened but refused to run is one whose project the user has no grant on,
 * so it says that in the card's own words; a retry cannot help.
 */
export function CardError({ kind, error, onRetry, actions }: { kind: ChartType; error: unknown; onRetry: () => void; actions: CardActions }) {
  return (
    <StateMessage
      kind={kind}
      actions={
        <>
          {canRetry(error) && <Button onClick={onRetry}>{t('action.retry')}</Button>}
          <OpenInEditor kind={kind} actions={actions} />
        </>
      }
    >
      <span role="alert">{isForbidden(error) ? t('widget.forbidden') : errorMessage(error)}</span>
    </StateMessage>
  );
}

/** A card that threw while drawing; `reset` draws it again. */
export function CardRenderFailed({ kind, onRetry }: { kind: ChartType; onRetry: () => void }) {
  return (
    <StateMessage kind={kind} actions={<Button onClick={onRetry}>{t('action.retry')}</Button>}>
      <span role="alert">{t('widget.render_failed')}</span>
    </StateMessage>
  );
}
