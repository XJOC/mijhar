import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';

import type { DashboardView, FilterValues, Tab, Widget } from '../../api/types';
import { buttonClass } from '../../components/Button';
import { EmptyBlock } from '../../components/EmptyState';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { newCardAddress } from '../create/newChoices';
import { PageCredit } from '../workspace/PageCredit';
import type { ArrangeModeProps } from './arrange/ArrangeMode';
import { BoardHost } from './arrange/BoardHost';
import { createLookStore } from './arrange/store';
import { useArrangeEntry, type ArrangeTarget } from './arrange/useArrangeEntry';
import { BoardBar } from './BoardBar';
import { DashboardHeader } from './DashboardHeader';
import { DrillNote } from './DrillNote';
import { DrillProvider } from './DrillProvider';
import { ErrorBoundary, FailureNotice } from './ErrorBoundary';
import { FilterBar } from './FilterBar';
import { readFilterValues, writeFilterValues } from './filters';
import { orderWidgets, pageBox } from './grid';
import { TabBoard } from './TabBoard';
import { EmptyTab, MissingTabNotice } from './TabNotices';
import { useReturnFocus } from './rowsReturn';
import { resolveOpenTab, runningCards, TAB_PANEL_ID, tabButtonId, tabWidgets, withOpenTab } from './tabs';
import { TabStrip } from './TabStrip';
import { useBoardLayout } from './useBoardLayout';
import { useCardFocus } from './useCardFocus';
import { useBoardFacts } from './useBoardFacts';

// Arrange mode loads when someone enters it.
const ArrangeMode = lazy(() => import('./arrange/ArrangeMode'));

// On a short window the filters scroll away, and the tabs stay under the name by themselves.
const SPLIT_TABS =
  'group-data-split/bar:sticky group-data-split/bar:top-3.5 group-data-split/bar:-mx-6 group-data-split/bar:px-6 group-data-split/bar:max-w-none max-phone:group-data-split/bar:top-21 max-phone:group-data-split/bar:-mx-3.5 max-phone:group-data-split/bar:px-3.5';

function hasValues(values: FilterValues): boolean {
  return Object.values(values).some((list) => list.length > 0);
}

/** A dashboard with no cards at all, with the way to the first one for whoever may add it. */
function EmptyBoard({ dashboardId, editable }: { dashboardId: number; editable: boolean }) {
  const location = useLocation();
  return (
    <EmptyBlock title={t('dashboard.no_widgets')} message={t(editable ? 'dashboard.no_widgets_build' : 'dashboard.no_widgets_viewer')}>
      {editable && (
        <Link to={newCardAddress(dashboardId, location)} className={`${buttonClass('primary')} mt-1 no-underline max-phone:h-11`}>
          <Icon name="plus" />
          {t('board.add_card')}
        </Link>
      )}
    </EmptyBlock>
  );
}

/**
 * The open tab's cards, or a sentence for a tab with none. A dashboard
 * without tabs is one board, as before; with tabs, the panel belongs to the
 * open tab.
 */
function Panel({ dashboard, tab, arranging, children }: { dashboard: DashboardView; tab: Tab | null; arranging: boolean; children: ReactNode }) {
  if (tab === null) {
    return <>{children}</>;
  }
  return (
    // Arrange mode has no tab strip to be labelled by, and has the room above the board in its toolbar.
    <div
      id={TAB_PANEL_ID}
      role="tabpanel"
      aria-labelledby={arranging ? undefined : tabButtonId(tab.id)}
      aria-label={`${dashboard.title}: ${tab.name}`}
      className={arranging ? '' : 'mt-3.5'}
    >
      {children}
    </div>
  );
}

/** The mode's own chunk; one that does not arrive says so, and a page load fetches it again. */
function ArrangeChunk(props: ArrangeModeProps) {
  return (
    <ErrorBoundary fallback={() => <FailureNotice message={t('dashboard.load_failed')} onRetry={() => window.location.reload()} />}>
      <Suspense fallback={<p role="status" className="py-3.5 text-label text-muted">{t('state.loading')}</p>}>
        <ArrangeMode {...props} />
      </Suspense>
    </ErrorBoundary>
  );
}

interface ViewHeadProps {
  dashboard: DashboardView;
  /** The open tab's cards. */
  shown: readonly Widget[];
  tab: Tab | null;
  /** The address named a tab the dashboard does not have. */
  missing: boolean;
  applied: FilterValues;
  admin: boolean;
  /** An arrangement was just saved. */
  saved: boolean;
  onArrange: (target: ArrangeTarget) => void;
}

/** Where the dashboard is and what is open on it, above the board. */
function ViewHead({ dashboard, shown, tab, missing, applied, admin, saved, onArrange }: ViewHeadProps) {
  const [params, setParams] = useSearchParams();
  const [noticeClosed, setNoticeClosed] = useState(false);
  return (
    <>
      <DashboardHeader dashboard={dashboard} admin={admin} tab={tab} running={runningCards(shown)} applied={applied} saved={saved} onArrange={onArrange} />
      <BoardBar title={dashboard.title}>
        {dashboard.filters.length > 0 && (
          <FilterBar
            key={dashboard.id}
            owner={{ kind: 'dashboards', id: dashboard.id }}
            filters={dashboard.filters}
            applied={applied}
            onApply={(values) => setParams(writeFilterValues(dashboard.filters, values, params))}
          />
        )}
        {tab !== null && <TabStrip tabs={dashboard.tabs} openId={tab.id} onOpen={(next) => setParams(withOpenTab(params, next))} className={SPLIT_TABS} />}
      </BoardBar>
      {dashboard.filters.length === 0 && tab === null && <div className="h-4.5" />}
      <DrillNote />
      {tab !== null && missing && !noticeClosed && <MissingTabNotice onClose={() => setNoticeClosed(true)} />}
    </>
  );
}

// The page's two columns in arrange mode: the board and the map. On a phone it is one page again.
const COLUMNS = 'grid h-full grid-cols-[minmax(0,1fr)_360px] max-sheet:grid-cols-[minmax(0,1fr)_300px] max-phone:block max-phone:h-auto';
const END_COLUMN = 'min-h-0 overflow-auto border-s border-seam bg-panel max-phone:overflow-visible max-phone:border-0 max-phone:bg-transparent max-phone:px-3.5 max-phone:pb-24';

/** The open tab and its cards in board order, as the address names them. */
function useOpenTab(dashboard: DashboardView, params: URLSearchParams) {
  const widgets = useMemo(() => orderWidgets(dashboard.widgets), [dashboard.widgets]);
  const { tab, missing } = useMemo(() => resolveOpenTab(dashboard.tabs, params.get('tab')), [dashboard.tabs, params]);
  const shown = useMemo(() => tabWidgets(widgets, tab), [widgets, tab]);
  useEffect(() => {
    // Start the renderer alongside the queries. A failed load belongs to the card boundary.
    if (shown.some(({ chart_type }) => ['line', 'area', 'pie', 'bar', 'combo', 'waterfall'].includes(chart_type))) {
      void import('./charts/register').catch(() => undefined);
    }
  }, [shown]);
  return { tab, missing, shown };
}

/** The changes to the applied filters that come from the board itself. */
function useFilterChanges(dashboard: DashboardView, applied: FilterValues) {
  const [params, setParams] = useSearchParams();
  // A click on a mark is its own history entry (the default), so Back undoes it.
  const applyFromMark = useCallback(
    (values: FilterValues) => setParams((current) => writeFilterValues(dashboard.filters, values, current)),
    [dashboard.filters, setParams],
  );
  const onClearFilters = hasValues(applied) ? () => setParams(writeFilterValues(dashboard.filters, {}, params)) : undefined;
  return { applyFromMark, onClearFilters };
}

/** What arrange mode needs from the page: where the board reads it, and where its end column goes. */
function useArrangeHosts(dashboardId: number, editable: boolean) {
  const arrange = useArrangeEntry(dashboardId, editable);
  const [store] = useState(createLookStore);
  const [asideHost, setAsideHost] = useState<HTMLDivElement | null>(null);
  const [visit, setVisit] = useState(0);
  return { arrange, store, asideHost, setAsideHost, visit, startOver: () => setVisit((last) => last + 1) };
}

export function DashboardContent({ dashboard }: { dashboard: DashboardView }) {
  // The URL holds the applied values and the open tab, so a copied link opens the dashboard as it was seen.
  const [params] = useSearchParams();
  const applied = useMemo(() => readFilterValues(dashboard.filters, params), [dashboard.filters, params]);
  const open = useOpenTab(dashboard, params);
  const { tab, shown } = open;
  const admin = useMe().data?.role === 'admin';
  // The server says whether this user builds here; on a locked dashboard they change nothing.
  const editable = dashboard.can_build && dashboard.lock === null;
  const layout = useBoardLayout();
  const { databaseName, savable } = useBoardFacts(dashboard.widgets, editable, admin);
  const { arrange, store, asideHost, setAsideHost, visit, startOver } = useArrangeHosts(dashboard.id, editable);

  useReturnFocus(dashboard.id);
  useCardFocus(dashboard);

  const { applyFromMark, onClearFilters } = useFilterChanges(dashboard, applied);

  const empty = tab === null ? <EmptyBoard dashboardId={dashboard.id} editable={editable} /> : <EmptyTab dashboardId={dashboard.id} tab={tab} editable={editable} />;
  // Arrange mode draws its own words over an empty board, which is a grid of free cells there.
  const board =
    shown.length === 0 && !arrange.arranging ? (
      empty
    ) : (
      <TabBoard widgets={shown} layout={layout} filters={applied} onClearFilters={onClearFilters} admin={admin} editable={editable} savable={savable} databaseName={databaseName} store={store} />
    );

  return (
    <DrillProvider dashboardId={dashboard.id} filters={dashboard.filters} applied={applied} onChange={applyFromMark}>
      <div className={arrange.arranging && !arrange.inline ? COLUMNS : 'contents'}>
        <div className={`${pageBox(layout)} [&_[data-board]_*]:scroll-mt-(--bar-h)`}>
          {arrange.arranging ? (
            <ArrangeChunk
              // Another tab, other cards, or a reload after a conflict starts the visit over.
              key={`${String(tab?.id)}:${shown.map((widget) => widget.id).sort().join()}:${String(visit)}`}
              dashboard={dashboard}
              tab={tab}
              widgets={shown}
              layout={layout}
              store={store}
              asideHost={asideHost}
              inline={arrange.inline}
              onLeave={arrange.leave}
              onReload={startOver}
            />
          ) : (
            <ViewHead
              dashboard={dashboard}
              {...open}
              applied={applied}
              admin={admin}
              saved={arrange.saved}
              onArrange={arrange.enter}
            />
          )}
          <Panel dashboard={dashboard} tab={tab} arranging={arrange.arranging}>
            <BoardHost store={store} tabbed={tab !== null}>
              {board}
            </BoardHost>
          </Panel>
          {!arrange.arranging && <PageCredit className="mt-3.5" />}
        </div>
        {arrange.arranging && <div ref={setAsideHost} className={arrange.inline ? `phone:hidden ${END_COLUMN}` : END_COLUMN} />}
      </div>
    </DrillProvider>
  );
}
