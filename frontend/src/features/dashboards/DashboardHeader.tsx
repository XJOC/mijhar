import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import type { DashboardView, FilterValues, Tab } from '../../api/types';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { buttonClass } from '../../components/Button';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { ExportPanel } from '../export/ExportPanel';
import { ReceiptStrip } from '../export/ReceiptStrip';
import { filtersSummary } from '../export/summary';
import { useDashboardExport } from '../export/useDashboardExport';
import { DashboardMenu, DashboardStar } from '../browse/DashboardTitleControls';
import { MenuRow } from '../browse/RowMenu';
import { newCardAddress } from '../create/newChoices';
import { useShell } from '../workspace/shell';
import { useDashboardCrumbs } from '../workspace/useDashboardCrumbs';
import { isPrivateCard } from './AnalyticCard';
import { isQueryCard } from './cardKind';
import type { ArrangeTarget } from './arrange/useArrangeEntry';
import { BoardFreshness } from './BoardFreshness';
import { NAMED_ACTION } from './cardTools';
import { downloadDashboardYaml } from './exportYaml';
import { LockButton, LockLine } from './Lock';
import { ReportsMenuItem } from './ReportsMenuItem';
import { PublicTag } from './share/PublicTag';
import { SharePanel } from './share/SharePanel';
import { hasTabs, openTabLink } from './tabs';

// The current address already includes the applied filters.
function useCopyLink(tab: Tab | null) {
  const [notice, setNotice] = useState<{ text: string; failed: boolean } | null>(null);
  useEffect(() => {
    if (notice === null) return;
    const timeout = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timeout);
  }, [notice]);
  async function copy() {
    try {
      const url = window.location.href;
      await navigator.clipboard.writeText(tab === null ? url : openTabLink(url, tab));
      const text = tab === null ? t('dashboard.link_copied') : t('tabs.link_copied').replace('{name}', tab.name);
      setNotice({ text, failed: false });
    } catch {
      setNotice({ text: t('share.copy_failed'), failed: true });
    }
  }
  return {
    item: { label: t('dashboard.copy_link'), icon: 'link' as const, run: () => void copy() },
    notice: (
      <span role="status" className={`self-center text-label empty:absolute ${notice?.failed === true ? 'text-down' : 'text-up'}`}>
        {notice?.text}
      </span>
    ),
  };
}

/** "تعديل اللوحة" and "أضف بطاقة", or the lock on a dashboard that holds a builder. Not on phones. */
function EditActions({ dashboard, tab }: { dashboard: DashboardView; tab: Tab | null }) {
  const location = useLocation();
  if (dashboard.lock !== null) {
    return (
      <LockButton reason={t('lock.dashboard')} className={`${NAMED_ACTION} text-muted max-phone:hidden`}>
        {t('board.edit')}
      </LockButton>
    );
  }
  return (
    <>
      <Link to={`/dashboards/${String(dashboard.id)}/edit${tab === null ? '' : `?tab=${String(tab.id)}`}`} className={`${buttonClass('primary')} no-underline max-phone:hidden`}>
        <Icon name="build" />
        {t('board.edit')}
      </Link>
      <Link to={newCardAddress(dashboard.id, location)} className={`${NAMED_ACTION} max-phone:hidden`}>
        <Icon name="plus" />
        {t('board.add_card')}
      </Link>
    </>
  );
}

interface HeaderProps {
  dashboard: DashboardView;
  /** Sharing, reports and public links are the admin's; building is the dashboard's `can_build`. */
  admin: boolean;
  /** The applied filter values, which an export carries. */
  applied: FilterValues;
  /** The open tab; null on a dashboard without tabs. */
  tab: Tab | null;
  /** The cards on show that run a query: there is something to refresh, and a time to tell. */
  running: readonly number[];
  /** An arrangement was just saved, so the row says so. */
  saved: boolean;
  /** Opens arrange mode. */
  onArrange: (target: ArrangeTarget) => void;
}

interface ActionsProps extends HeaderProps {
  privateBoard: boolean;
  exporter: ReturnType<typeof useDashboardExport>;
  shareOpen: boolean;
  onShareOpen: (open: boolean) => void;
}

/** What is used monthly or less, behind "…". */
function MoreMenu({ dashboard, admin, applied, onArrange, copy, privateBoard }: ActionsProps & { copy: ReturnType<typeof useCopyLink> }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const matchLayouts = () => void navigate(`/settings/metabase-layouts?dashboard=${String(dashboard.id)}`);
  const canReport = !privateBoard && dashboard.widgets.some(widget => isQueryCard(widget) && !widget.visual_config.pivot_levels);
  return (
    // The menu's own trigger is sized for a tile; here it is one of the row's actions.
    <div className="flex justify-center [&>div>button]:size-10 max-phone:items-stretch max-phone:[&>div]:w-full max-phone:[&>div>button]:h-full max-phone:[&>div>button]:w-full">
      <DashboardMenu
        dashboard={dashboard}
        leading={(close) => (
          <>
            <MenuRow close={close} item={copy.item} />
            {admin && (
              <>
                <MenuRow close={close} item={{ label: t('layouts.title'), icon: 'grid', run: matchLayouts }} />
                {canReport && <ReportsMenuItem dashboard={dashboard} applied={applied} close={close} />}
                {!privateBoard && <MenuRow close={close} item={{ label: t('dashboard.download_yaml'), icon: 'download', run: () => void downloadDashboardYaml(dashboard, queryClient).catch(() => undefined) }} />}
              </>
            )}
          </>
        )}
        onArrange={() => onArrange('map')}
      />
    </div>
  );
}

/** Keep actions on the current board ahead of export and public sharing. */
function HeaderActions(props: ActionsProps) {
  const { dashboard, admin, tab, running, applied, saved, onArrange, exporter, shareOpen, onShareOpen, privateBoard } = props;
  const queryClient = useQueryClient();
  const copy = useCopyLink(tab);
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-2 max-phone:w-full">
      <span role="status" className="self-center text-label text-up empty:absolute">
        {saved ? t('arrange.saved') : ''}
      </span>
      {copy.notice}
      <div role="group" aria-label={t('dashboard.actions')} className="flex flex-wrap items-center gap-0.5 max-phone:grid max-phone:w-full max-phone:auto-cols-fr max-phone:grid-flow-col max-phone:items-stretch">
        {dashboard.can_build && <EditActions dashboard={dashboard} tab={tab} />}
        {dashboard.can_build && dashboard.lock === null && (
          <button type="button" aria-label={t('arrange.menu')} title={t('arrange.menu')} onClick={() => onArrange('board')} className={NAMED_ACTION}>
            <Icon name="grid" />
            {t('board.arrange')}
          </button>
        )}
        {!dashboard.can_build && (
          <button type="button" title={copy.item.label} onClick={copy.item.run} className={NAMED_ACTION}>
            <Icon name="link" />
            {t('board.copy_link')}
          </button>
        )}
        {!privateBoard && <ExportPanel dashboard={dashboard} openTab={tab} applied={applied} busy={exporter.state.phase === 'running'} onStart={exporter.start} triggerClassName={NAMED_ACTION} />}
        {admin && !privateBoard && <SharePanel dashboard={dashboard} applied={applied} open={shareOpen} onOpenChange={onShareOpen} triggerClassName={NAMED_ACTION} />}
        {running.length > 0 && (
          // Only the open tab's cards are mounted, so only they refetch; the other tabs' results
          // are marked old and run again when their tab is next opened.
          <button
            type="button"
            aria-label={tab === null ? t('dashboard.refresh_all') : t('tabs.refresh')}
            title={tab === null ? t('dashboard.refresh_all') : t('tabs.refresh')}
            onClick={() => void queryClient.invalidateQueries({ queryKey: ['widgets'] })}
            className={NAMED_ACTION}
          >
            <Icon name="refresh" />
            {t('widget.refresh')}
          </button>
        )}
        {dashboard.can_build && <MoreMenu {...props} copy={copy} />}
      </div>
    </div>
  );
}

/** The folders down to a dashboard, unless the open sidebar already shows where it sits; on a phone that is in a drawer. */
export function BoardCrumbs({ dashboardId }: { dashboardId: number }) {
  const { columnShown } = useShell();
  const crumbs = useDashboardCrumbs(dashboardId);
  return (
    <div className={`mb-2 ${columnShown ? 'hidden max-phone:block' : ''}`}>
      <Breadcrumbs items={crumbs} />
    </div>
  );
}

/** Where the dashboard sits, its title and description, and what can be done to all of it. */
export function DashboardHeader(props: HeaderProps) {
  const privateBoard = props.dashboard.widgets.some(isPrivateCard);
  // Changing eligibility unmounts any open share panel and cancels the previous export and its retry.
  return <BoardHeader key={privateBoard ? 'private' : 'regular'} {...props} privateBoard={privateBoard} />;
}

function BoardHeader(props: HeaderProps & { privateBoard: boolean }) {
  const { dashboard, admin, tab, applied, running, privateBoard } = props;
  const exporter = useDashboardExport(dashboard, applied, tab);
  const [shareOpen, setShareOpen] = useState(false);
  return (
    <>
      <BoardCrumbs dashboardId={dashboard.id} />
      <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {/* A name on two lines keeps its star beside it. */}
            <div className="flex min-w-0 items-center gap-x-3">
              <h1 className="page-title min-w-0 wrap-anywhere">{dashboard.title}</h1>
              <DashboardStar dashboard={dashboard} />
            </div>
            {admin && !privateBoard && <PublicTag dashboardId={dashboard.id} onOpen={() => setShareOpen(true)} />}
          </div>
          <p className="mt-1 flex flex-wrap gap-x-4 text-label text-muted empty:hidden">
            {dashboard.description !== '' && <span className="text-pretty">{dashboard.description}</span>}
            <BoardFreshness widgets={running} />
          </p>
        </div>
        <HeaderActions {...props} exporter={exporter} shareOpen={shareOpen} onShareOpen={setShareOpen} />
      </div>
      {dashboard.lock !== null && <LockLine className="mt-3">{t('lock.dashboard')}</LockLine>}
      {!privateBoard && (
        <ReceiptStrip
          state={exporter.state}
          format={exporter.format}
          filters={filtersSummary(dashboard.filters, applied)}
          tabbed={hasTabs(dashboard.tabs)}
          tab={exporter.covered}
          onCancel={exporter.cancel}
          onRebuild={exporter.retry}
          onClose={exporter.dismiss}
        />
      )}
    </>
  );
}
