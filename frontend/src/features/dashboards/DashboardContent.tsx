import { lazy, Suspense, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { accessDenied, accessKey, subscribeAccess } from '../../api/session';
import type { DashboardView, FilterValues, Tab, Widget } from '../../api/types';
import { EmptyState } from '../../components/EmptyState';
import { Skeleton } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useMe } from '../auth/useMe';
import { PageCredit } from '../workspace/PageCredit';
import type { ArrangeModeProps } from './arrange/ArrangeMode';
import { BoardHost } from './arrange/BoardHost';
import { createLookStore } from './arrange/store';
import { useArrangeEntry, type ArrangeTarget } from './arrange/useArrangeEntry';
import { DashboardHeader } from './DashboardHeader';
import { DrillNote } from './DrillNote';
import { DrillProvider } from './DrillProvider';
import { ErrorBoundary, FailureNotice } from './ErrorBoundary';
import { FilterBar } from './FilterBar';
import { readFilterValues, writeFilterValues } from './filters';
import { linkedPair, type LinkedPair } from './linkedFilters';
import { useDashboard } from './useDashboard';
import { useLinkedFilters, type LinkedFilters } from './useLinkedFilters';
import { orderWidgets } from './grid';
import { TabBoard } from './TabBoard';
import { EmptyTab, MissingTabNotice } from './TabNotices';
import { useReturnFocus } from './rowsReturn';
import { resolveOpenTab, runsQueries, TAB_PANEL_ID, tabButtonId, tabWidgets, withOpenTab } from './tabs';
import { TabStrip } from './TabStrip';
import { useBoardLayout } from './useBoardLayout';
import { useCardFocus } from './useCardFocus';
import { useBoardFacts } from './useBoardFacts';

// Arrange mode loads when someone enters it.
const ArrangeMode = lazy(() => import('./arrange/ArrangeMode'));

function hasValues(values: FilterValues): boolean {
  return Object.values(values).some((list) => list.length > 0);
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
  applied: FilterValues | null;
  linked?: LinkedFilters;
  onApply: (values: FilterValues) => void;
  admin: boolean;
  /** An arrangement was just saved. */
  saved: boolean;
  onArrange: (target: ArrangeTarget) => void;
}

/** Where the dashboard is and what is open on it, above the board. */
function ViewHead({ dashboard, shown, tab, missing, applied, linked, onApply, admin, saved, onArrange }: ViewHeadProps) {
  const [params, setParams] = useSearchParams();
  const [noticeClosed, setNoticeClosed] = useState(false);
  return (
    <>
      {applied ? (
        <DashboardHeader dashboard={dashboard} admin={admin} tab={tab} canRefresh={runsQueries(shown)} applied={applied} saved={saved} onArrange={onArrange} />
      ) : (
        <h1 className="mt-2 text-board-title font-semibold wrap-anywhere max-phone:text-headline">{dashboard.title}</h1>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-5 max-phone:contents">
        {dashboard.filters.length > 0 && (
          <FilterBar
            key={dashboard.id}
            owner={{ kind: 'dashboards', id: dashboard.id }}
            filters={dashboard.filters}
            applied={linked?.input ?? applied ?? {}}
            linked={linked}
            onApply={onApply}
          />
        )}
        {applied && tab !== null && <TabStrip tabs={dashboard.tabs} openId={tab.id} onOpen={(next) => setParams(withOpenTab(params, next))} />}
      </div>
      {dashboard.filters.length === 0 && tab === null && <div className="h-4.5" />}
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

/** What arrange mode needs from the page: where the board reads it, and where its end column goes. */
function useArrangeHosts(dashboardId: number, editable: boolean) {
  const arrange = useArrangeEntry(dashboardId, editable);
  const [store] = useState(createLookStore);
  const [asideHost, setAsideHost] = useState<HTMLDivElement | null>(null);
  const [visit, setVisit] = useState(0);
  return { arrange, store, asideHost, setAsideHost, visit, startOver: () => setVisit((last) => last + 1) };
}

type BoardProps = { dashboard: DashboardView; applied: FilterValues | null; linked?: LinkedFilters; onApply: (values: FilterValues) => void };

function Board({ dashboard, applied, linked, onApply }: BoardProps) {
  const [params] = useSearchParams();
  const open = useOpenTab(dashboard, params);
  const { tab, shown } = open;
  const admin = useMe().data?.role === 'admin';
  // The server says whether this user builds here; on a locked dashboard they change nothing.
  const editable = dashboard.can_build && dashboard.lock === null;
  const layout = useBoardLayout();
  const { databaseName, savable } = useBoardFacts(dashboard.widgets, editable, admin);
  const { arrange, store, asideHost, setAsideHost, visit, startOver } = useArrangeHosts(dashboard.id, editable);

  useReturnFocus(dashboard.id);
  const onClearFilters = applied && hasValues(applied) ? () => onApply({}) : undefined;

  const empty = tab === null ? <EmptyState message={t('dashboard.no_widgets')} /> : <EmptyTab dashboardId={dashboard.id} tab={tab} editable={editable} />;
  // Arrange mode draws its own words over an empty board, which is a grid of free cells there.
  const board = applied && (shown.length === 0 && !arrange.arranging ? empty : (
    <TabBoard widgets={shown} layout={layout} filters={applied} onClearFilters={onClearFilters} admin={admin} editable={editable} savable={savable} databaseName={databaseName} store={store} />
  ));

  return (
    <div className={arrange.arranging && !arrange.inline ? COLUMNS : 'contents'}>
      <div className="h-full min-w-0 overflow-auto px-6 pt-4.5 pb-6 max-phone:h-auto max-phone:overflow-visible max-phone:px-3.5 max-phone:pt-3.5">
        {arrange.arranging && applied ? (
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
            linked={linked}
            onApply={onApply}
            admin={admin}
            saved={arrange.saved}
            onArrange={arrange.enter}
          />
        )}
        {!applied && (linked?.status.problem === 'checking' || linked?.batch.checking) && <Skeleton />}
        {applied && (
          <DrillProvider dashboardId={dashboard.id} filters={dashboard.filters} applied={applied} onChange={linked?.fromMark ?? onApply}>
            {!arrange.arranging && <DrillNote />}
            <Panel dashboard={dashboard} tab={tab} arranging={arrange.arranging}>
              <BoardHost store={store} tabbed={tab !== null}>{board}</BoardHost>
            </Panel>
          </DrillProvider>
        )}
        {!arrange.arranging && <PageCredit className="mt-3.5" />}
      </div>
      {arrange.arranging && <div ref={setAsideHost} className={arrange.inline ? `phone:hidden ${END_COLUMN}` : END_COLUMN} />}
    </div>
  );
}

function IndependentBoard({ dashboard }: { dashboard: DashboardView }) {
  const [params, setParams] = useSearchParams();
  const applied = useMemo(() => readFilterValues(dashboard.filters, params), [dashboard.filters, params]);
  useCardFocus(dashboard);
  return <Board dashboard={dashboard} applied={applied} onApply={(values) => setParams(writeFilterValues(dashboard.filters, values, params))} />;
}

function Unavailable() {
  return <p role="alert" className="px-6 py-4.5 text-ink">{t('filterView.denied')}</p>;
}

function LinkedBoard({ dashboard, pair, scope }: { dashboard: DashboardView; pair: LinkedPair; scope: string }) {
  const linked = useLinkedFilters(dashboard, pair, scope);
  if (linked.denied) return <Unavailable />;
  return <Board dashboard={dashboard} linked={linked} applied={linked.applied} onApply={linked.apply} />;
}

function LinkedScope({ dashboard, pair }: { dashboard: DashboardView; pair: LinkedPair }) {
  const me = useMe();
  const denied = useSyncExternalStore(subscribeAccess, accessDenied, accessDenied);
  // Viewers do not receive source SQL. A newly read definition invalidates both lists even with identical names.
  const definition = useDashboard(dashboard.id, false);
  if (denied || !me.isSuccess || !me.data.access_revision || definition.isError) return <Unavailable />;
  if (me.fetchStatus !== 'idle' || definition.fetchStatus !== 'idle') return <p role="status" className="p-6">{t('filterView.checking')}</p>;
  const scope = JSON.stringify([accessKey(me.data), dashboard.id, definition.dataUpdatedAt, pair.parent.values_query?.project_id, pair.parent.name, pair.child.name]);
  return <LinkedBoard key={scope} scope={scope} dashboard={dashboard} pair={pair} />;
}

export function DashboardContent({ dashboard }: { dashboard: DashboardView }) {
  const pair = linkedPair(dashboard.filters);
  if (pair === undefined) return <IndependentBoard dashboard={dashboard} />;
  if (!pair) return <Unavailable />;
  return <LinkedScope dashboard={dashboard} pair={pair} />;
}
