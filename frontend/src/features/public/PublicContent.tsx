import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import type { PublicDashboard } from '../../api/types';
import { EmptyState } from '../../components/EmptyState';
import { t } from '../../i18n';
import { orderWidgets } from '../dashboards/grid';
import { MissingTabNotice } from '../dashboards/TabNotices';
import { TabStrip } from '../dashboards/TabStrip';
import { resolveOpenTab, TAB_PANEL_ID, tabButtonId, tabWidgets, withOpenTab } from '../dashboards/tabs';
import { FrozenFiltersLine } from './FilterChips';
import { publicFrozenFilters } from './frozenFilters';
import { PublicBoard } from './PublicBoard';

/**
 * The dashboard as the link shows it: its title, the filters the link froze,
 * its tabs and its board. The address holds the open tab and nothing else, so a
 * filter value written into it changes nothing.
 */
export function PublicContent({ token, dashboard }: { token: string; dashboard: PublicDashboard }) {
  const [params, setParams] = useSearchParams();
  const [noticeClosed, setNoticeClosed] = useState(false);
  const { tab, missing } = useMemo(() => resolveOpenTab(dashboard.tabs, params.get('tab')), [dashboard.tabs, params]);
  const shown = useMemo(() => tabWidgets(orderWidgets(dashboard.widgets), tab), [dashboard.widgets, tab]);
  const filters = useMemo(() => publicFrozenFilters(dashboard.filters), [dashboard.filters]);

  const board =
    shown.length === 0 ? <EmptyState message={t(tab === null ? 'dashboard.no_widgets' : 'tabs.empty_viewer')} /> : <PublicBoard token={token} widgets={shown} layout={dashboard.layout} />;
  return (
    <>
      <h1 className="text-board-title font-bold text-balance max-phone:text-headline">{dashboard.title}</h1>
      {dashboard.description !== '' && <p className="mt-0.5 text-control text-muted text-pretty">{dashboard.description}</p>}
      <FrozenFiltersLine filters={filters} />
      {filters.length === 0 && <div className="h-4.5" />}
      {tab !== null && <TabStrip tabs={dashboard.tabs} openId={tab.id} onOpen={(next) => setParams(withOpenTab(params, next))} />}
      {tab !== null && missing && !noticeClosed && <MissingTabNotice onClose={() => setNoticeClosed(true)} />}
      {tab === null ? (
        board
      ) : (
        <div id={TAB_PANEL_ID} role="tabpanel" aria-labelledby={tabButtonId(tab.id)} aria-label={`${dashboard.title}: ${tab.name}`} className="mt-3.5">
          {board}
        </div>
      )}
    </>
  );
}
